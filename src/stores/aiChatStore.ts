import { create } from 'zustand';
import { useFinanceStore } from './useFinanceStore';
import { animationsOn } from '@/utils/motion';
import { generateUUID } from '@/utils/uuid';
import { generateAssistantReply } from '@/features/ai/utils/localAssistant';
import {
  DEFAULT_CHAT_MODEL,
  SARVAM_TOKEN_FACTORY_MODELS,
  fetchAvailableModels,
  type SarvamModelInfo,
} from '@/lib/aiClient';
import type {
  AIChatMessage,
  AIConversationThread,
  AssistantMode,
} from '@/features/ai/types';

interface AiChatState {
  threads: AIConversationThread[];
  activeThreadId: string | null;
  mode: AssistantMode;
  isTyping: boolean;
  selectedModel: string;
  availableModels: SarvamModelInfo[];
  sarvamConfigured: boolean | null;
  setMode: (mode: AssistantMode) => void;
  setSelectedModel: (modelId: string) => void;
  refreshAvailableModels: () => Promise<void>;
  startNewChat: (mode?: AssistantMode) => void;
  selectThread: (threadId: string) => void;
  deleteThread: (threadId: string) => void;
  sendPrompt: (rawText: string) => Promise<void>;
  appendExchange: (
    userText: string,
    assistantText: string,
    options?: { card?: AIChatMessage['card']; followUps?: string[] }
  ) => void;
}

const MAX_THREADS = 20;

function makeTitle(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  return clean.length > 36 ? `${clean.slice(0, 33).trimEnd()}...` : clean;
}

export const useAiChatStore = create<AiChatState>((set, get) => ({
  threads: [],
  activeThreadId: null,
  mode: 'assistant',
  isTyping: false,
  selectedModel: DEFAULT_CHAT_MODEL,
  availableModels: SARVAM_TOKEN_FACTORY_MODELS,
  sarvamConfigured: null,

  setSelectedModel: (modelId) => {
    const clean = modelId.trim();
    if (!clean) return;
    set({ selectedModel: clean });
  },

  refreshAvailableModels: async () => {
    try {
      const result = await fetchAvailableModels();
      const models =
        result.models.length > 0 ? result.models : SARVAM_TOKEN_FACTORY_MODELS;
      const current = get().selectedModel;
      const hasCurrent = models.some((m) => m.id === current);
      set({
        availableModels: models,
        sarvamConfigured: result.sarvamConfigured,
        selectedModel: hasCurrent ? current : result.defaultChatModel,
      });
    } catch {
      set({ sarvamConfigured: false });
    }
  },

  setMode: (mode) => {
    set((state) => {
      if (!state.activeThreadId) return { mode };
      return {
        mode,
        threads: state.threads.map((t) =>
          t.id === state.activeThreadId ? { ...t, mode } : t
        ),
      };
    });
  },

  startNewChat: (mode) => {
    set((state) => ({
      activeThreadId: null,
      mode: mode ?? state.mode,
      isTyping: false,
    }));
  },

  selectThread: (threadId) => {
    const target = get().threads.find((t) => t.id === threadId);
    if (!target) return;
    set({
      activeThreadId: threadId,
      mode: target.mode,
      isTyping: false,
    });
  },

  deleteThread: (threadId) => {
    set((state) => ({
      threads: state.threads.filter((t) => t.id !== threadId),
      activeThreadId:
        state.activeThreadId === threadId ? null : state.activeThreadId,
    }));
  },

  appendExchange: (userText, assistantText, options) => {
    const cleanUser = userText.trim();
    const cleanAssistant = assistantText.trim();
    if (!cleanUser && !cleanAssistant) return;

    const now = new Date().toISOString();
    const added: AIChatMessage[] = [];
    if (cleanUser) {
      added.push({
        id: generateUUID(),
        sender: 'user',
        text: cleanUser,
        timestamp: now,
      });
    }
    if (cleanAssistant) {
      added.push({
        id: generateUUID(),
        sender: 'assistant',
        text: cleanAssistant,
        card: options?.card,
        followUps: options?.followUps,
        timestamp: now,
      });
    }

    const currentMode = get().mode;
    const threadId = get().activeThreadId;
    if (!threadId) {
      const nextId = generateUUID();
      const newThread: AIConversationThread = {
        id: nextId,
        title: makeTitle(cleanUser || cleanAssistant),
        mode: currentMode,
        updatedAt: now,
        messages: added,
      };
      set((state) => ({
        activeThreadId: nextId,
        threads: [newThread, ...state.threads].slice(0, MAX_THREADS),
      }));
    } else {
      set((state) => ({
        threads: state.threads
          .map((t) =>
            t.id === threadId
              ? { ...t, updatedAt: now, messages: [...t.messages, ...added] }
              : t
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      }));
    }
  },

  sendPrompt: async (rawText) => {
    const text = rawText.trim();
    if (!text || get().isTyping) return;

    const now = new Date().toISOString();
    const userMessage: AIChatMessage = {
      id: generateUUID(),
      sender: 'user',
      text,
      timestamp: now,
    };

    const currentMode = get().mode;
    let threadId = get().activeThreadId;
    let priorHistory: AIChatMessage[] = [];

    if (!threadId) {
      threadId = generateUUID();
      const newThread: AIConversationThread = {
        id: threadId,
        title: makeTitle(text),
        mode: currentMode,
        updatedAt: now,
        messages: [userMessage],
      };
      set((state) => ({
        activeThreadId: threadId,
        threads: [newThread, ...state.threads].slice(0, MAX_THREADS),
        isTyping: true,
      }));
    } else {
      const existing = get().threads.find((t) => t.id === threadId);
      priorHistory = existing?.messages ?? [];
      set((state) => ({
        isTyping: true,
        threads: state.threads
          .map((t) =>
            t.id === threadId
              ? { ...t, updatedAt: now, messages: [...t.messages, userMessage] }
              : t
          )
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      }));
    }

    const finance = useFinanceStore.getState();
    const minDelay = animationsOn() ? 450 : 0;
    const delayPromise =
      minDelay > 0
        ? new Promise((resolve) => setTimeout(resolve, minDelay))
        : Promise.resolve();

    try {
      const [reply] = await Promise.all([
        generateAssistantReply(text, {
          mode: currentMode,
          summary: finance.summary,
          accounts: finance.accounts,
          categories: finance.categories,
          cycleStartDay: finance.cycleStartDay,
          history: priorHistory,
          model: get().selectedModel,
        }),
        delayPromise,
      ]);

      const assistantMessage: AIChatMessage = {
        id: generateUUID(),
        sender: 'assistant',
        text: reply.text,
        card: reply.card,
        followUps: reply.followUps,
        timestamp: new Date().toISOString(),
      };

      set((state) => ({
        isTyping: false,
        threads: state.threads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                updatedAt: assistantMessage.timestamp,
                messages: [...t.messages, assistantMessage],
              }
            : t
        ),
      }));
    } catch {
      const fallbackMessage: AIChatMessage = {
        id: generateUUID(),
        sender: 'assistant',
        text: "I couldn't read your local ledger just now. Please try asking again.",
        followUps: ['Analyze my spending', 'Check my budget'],
        timestamp: new Date().toISOString(),
      };
      set((state) => ({
        isTyping: false,
        threads: state.threads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                updatedAt: fallbackMessage.timestamp,
                messages: [...t.messages, fallbackMessage],
              }
            : t
        ),
      }));
    }
  },
}));
