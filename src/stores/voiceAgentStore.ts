import { create } from 'zustand';
import {
  buildFullFinanceContextSnapshot,
  classifyConfirmationUtterance,
  executeMoneyProposal,
  getGreetingForLanguage,
  planAgentTurn,
  planFromRemoteToolCall,
  SUPPORTED_VOICE_LANGUAGES,
  type AgentMoneyProposal,
} from '@/features/ai/agent/agentEngine';
import type { VoiceMascotState } from '@/features/ai/components/PeryfiMascot3D';
import {
  isWebSpeechSupported,
  voiceEngine,
  type AgentStepEvent,
} from '@/features/ai/voice/voiceEngine';
import { useAiChatStore } from '@/stores/aiChatStore';
import { useAiConnectorsStore } from '@/stores/aiConnectorsStore';
import { haptics } from '@/utils/haptics';
import { generateUUID } from '@/utils/uuid';

export type LiveActionVisualKind =
  | 'spending'
  | 'budget'
  | 'goals'
  | 'loans'
  | 'transaction'
  | 'subscription'
  | 'navigation'
  | 'connector'
  | 'general';

export type VoiceStoreBackendMode = 'connecting' | 'sarvam_live' | 'local_fallback';

export interface LiveActionRow {
  id: string;
  label: string;
  value: string;
  progress?: number;
  highlight?: boolean;
}

export interface LiveActionItem {
  id: string;
  kind: LiveActionVisualKind;
  title: string;
  status: 'working' | 'confirming' | 'done' | 'cancelled';
  statusLabel: string;
  metricLabel?: string;
  metricValue?: string;
  rows: LiveActionRow[];
  collapsedTitle?: string;
  collapsedSubtitle?: string;
  route?: string;
}

type VoiceLevelHandler = (level: number) => void;
let voiceLevelHandler: VoiceLevelHandler | null = null;
let navigateHandler: ((route: string) => void) | null = null;

/** Lets VoiceAgentOverlay attach its Reanimated SharedValue setter with zero React re-renders. */
export function registerVoiceLevelHandler(handler: VoiceLevelHandler | null): void {
  voiceLevelHandler = handler;
}

/** Lets VoiceAgentOverlay attach the expo-router navigation function for voice callbacks. */
export function registerAgentNavigator(handler: ((route: string) => void) | null): void {
  navigateHandler = handler;
}

function emitLevel(level: number): void {
  voiceLevelHandler?.(Math.max(0, Math.min(1, level)));
}

function detectAutoVoiceLanguage(): string {
  let raw = '';
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
      raw = navigator.language;
    } else if (typeof Intl !== 'undefined') {
      raw = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    }
  } catch {
    raw = '';
  }
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'en-IN';
  const exact = SUPPORTED_VOICE_LANGUAGES.find(
    (l) => l.code !== 'auto' && l.code.toLowerCase() === lower
  );
  if (exact) return exact.code;
  const prefix = lower.split('-')[0];
  const byPrefix = SUPPORTED_VOICE_LANGUAGES.find(
    (l) => l.code !== 'auto' && l.code.toLowerCase().startsWith(`${prefix}-`)
  );
  return byPrefix?.code ?? 'en-IN';
}

function resolveConcreteLanguage(lang: string): string {
  return lang === 'auto' ? detectAutoVoiceLanguage() : lang;
}

function kindFromProposal(proposal: AgentMoneyProposal): LiveActionVisualKind {
  switch (proposal.kind) {
    case 'create_goal':
      return 'goals';
    case 'set_budget':
      return 'budget';
    case 'create_loan':
      return 'loans';
    case 'create_subscription':
      return 'subscription';
    default:
      return 'transaction';
  }
}

function inferWorkingMeta(text: string): { kind: LiveActionVisualKind; title: string; label: string } {
  const lower = text.toLowerCase();
  if (/\b(budget|limit|cap)\b/i.test(lower)) {
    return { kind: 'budget', title: 'Budget', label: 'Checking budget...' };
  }
  if (/\b(goal|save|target)\b/i.test(lower)) {
    return { kind: 'goals', title: 'Goals', label: 'Checking goals...' };
  }
  if (/\b(loan|lent|borrowed|udhaar)\b/i.test(lower)) {
    return { kind: 'loans', title: 'Loans', label: 'Checking loans...' };
  }
  if (/\b(subscription|recurring|bill)\b/i.test(lower)) {
    return { kind: 'subscription', title: 'Subscriptions', label: 'Checking bills...' };
  }
  if (/\b(spend|expense|analytics|breakdown|summary|pulse)\b/i.test(lower)) {
    return { kind: 'spending', title: 'Spending', label: 'Checking spending...' };
  }
  if (/\b(add|edit|update|delete|remove|paid|spent|received)\b/i.test(lower)) {
    return { kind: 'transaction', title: 'Transaction', label: 'Preparing entry...' };
  }
  if (/\b(open|show|go to|kholo|dikhao)\b/i.test(lower)) {
    return { kind: 'navigation', title: 'Navigating', label: 'Opening screen...' };
  }
  return { kind: 'general', title: 'peryfi.ai', label: 'Checking finances...' };
}

interface VoiceAgentState {
  chatSheetOpen: boolean;
  liveOpen: boolean;
  phase: VoiceMascotState;
  language: string;
  userCaption: string;
  assistantCaption: string;
  statusNote: string | null;
  actionItems: LiveActionItem[];
  pendingProposal: AgentMoneyProposal | null;
  isExecuting: boolean;
  micSupported: boolean;
  micError: string | null;
  sessionId: number;
  isMuted: boolean;
  isPaused: boolean;
  captionsVisible: boolean;
  backendMode: VoiceStoreBackendMode;
  openChatSheet: () => void;
  closeChatSheet: () => void;
  startLiveSession: () => void;
  interrupt: () => void;
  submitUtterance: (text: string, navigate?: (route: string) => void) => Promise<void>;
  confirmPendingAction: (navigate?: (route: string) => void) => Promise<void>;
  cancelPendingAction: () => Promise<void>;
  setLanguage: (lang: string) => void;
  setPendingProposal: (proposal: AgentMoneyProposal | null) => void;
  toggleMute: () => void;
  togglePause: () => void;
  toggleCaptions: () => void;
  exitLiveSession: () => void;
  finishExit: () => void;
}

export const useVoiceAgentStore = create<VoiceAgentState>((set, get) => {
  let pendingLiveAssistantText = '';
  let lastLiveUserText = '';

  const updateActionItem = (id: string, patch: Partial<LiveActionItem>) => {
    set((state) => ({
      actionItems: state.actionItems.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const beginLocalListening = (expectedSession: number) => {
    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    if (get().isPaused) return;
    const { language, pendingProposal, isMuted } = get();
    set({
      phase: pendingProposal ? 'confirming' : 'listening',
      micSupported: isWebSpeechSupported(),
      micError: null,
    });

    if (isMuted) {
      emitLevel(0);
      return;
    }

    voiceEngine.startListening({
      language: resolveConcreteLanguage(language),
      onInterimTranscript: (interim) => {
        if (get().sessionId !== expectedSession) return;
        set({ userCaption: interim });
      },
      onFinalTranscript: (finalText) => {
        if (get().sessionId !== expectedSession) return;
        set({ userCaption: finalText });
        void get().submitUtterance(finalText, navigateHandler ?? undefined);
      },
      onLevel: emitLevel,
      onError: (msg) => {
        if (get().sessionId !== expectedSession) return;
        set({ micError: msg });
      },
    });
  };

  const beginLiveListening = (expectedSession: number) => {
    if (get().sessionId !== expectedSession || !get().liveOpen || get().isPaused) return;
    set({
      phase: get().pendingProposal ? 'confirming' : 'listening',
      micError: null,
    });
    void voiceEngine.startLiveAudioStream(emitLevel, (err) => {
      if (get().sessionId !== expectedSession) return;
      set({ micError: err });
    });
  };

  const runLocalTurn = async (
    text: string,
    expectedSession: number,
    execNav?: (route: string) => void
  ) => {
    const workingMeta = inferWorkingMeta(text);
    const itemId = generateUUID();
    const workingItem: LiveActionItem = {
      id: itemId,
      kind: workingMeta.kind,
      title: workingMeta.title,
      status: 'working',
      statusLabel: workingMeta.label,
      rows: [],
    };

    set((state) => ({
      phase: 'thinking',
      statusNote: workingMeta.label,
      actionItems: [...state.actionItems.slice(-3), workingItem],
    }));

    const aiChat = useAiChatStore.getState();
    const activeThread = aiChat.threads.find((t) => t.id === aiChat.activeThreadId);

    const result = await planAgentTurn(text, {
      mode: aiChat.mode,
      history: activeThread?.messages ?? [],
    });

    if (get().sessionId !== expectedSession || !get().liveOpen) return;

    useAiChatStore.getState().appendExchange(text, result.replyText, {
      card: result.card,
      followUps: result.followUps,
    });

    if (result.proposal) {
      const p = result.proposal;
      updateActionItem(itemId, {
        kind: kindFromProposal(p),
        title: p.title,
        status: 'confirming',
        statusLabel: 'Confirm to save',
        rows: p.details.map((d, idx) => ({
          id: `${itemId}-d-${idx}`,
          label: d.label,
          value: d.value,
          highlight: idx === 0,
        })),
        collapsedTitle: p.title,
        collapsedSubtitle: p.summary,
        route: p.targetRoute,
      });

      set({
        pendingProposal: p,
        phase: 'confirming',
        assistantCaption: p.spokenConfirmation,
        statusNote: 'Confirmation required',
      });
      haptics.warning();
      await speakThenListen(p.spokenConfirmation, expectedSession, {
        stayConfirming: true,
      });
      return;
    }

    if (result.connectorAction) {
      const action = result.connectorAction;
      useAiConnectorsStore.getState().setConnector(action.connectorId, action.connected);
      updateActionItem(itemId, {
        kind: 'connector',
        title: action.name,
        status: 'done',
        statusLabel: action.connected ? 'Connected' : 'Disconnected',
        rows: [
          {
            id: `${itemId}-conn`,
            label: action.name,
            value: action.connected ? 'Connected' : 'Disconnected',
            highlight: action.connected,
          },
        ],
        collapsedTitle: action.name,
        collapsedSubtitle: action.connected
          ? `${action.name} connected`
          : `${action.name} disconnected`,
      });
      if (action.connected) {
        haptics.success();
      } else {
        haptics.tap();
      }
      set({ statusNote: result.statusNote ?? `${action.name} updated` });
    } else if (result.navigation) {
      // Navigate behind the live overlay so tapping X reveals the screen instantly.
      if (execNav) {
        execNav(result.navigation.route);
      }
      updateActionItem(itemId, {
        kind: 'navigation',
        title: result.navigation.screenName,
        status: 'done',
        statusLabel: 'Ready',
        rows: [
          {
            id: `${itemId}-nav`,
            label: result.navigation.screenName,
            value: 'Opened',
            highlight: true,
          },
        ],
        collapsedTitle: result.navigation.screenName,
        collapsedSubtitle: `Opened ${result.navigation.screenName}`,
        route: result.navigation.route,
      });
      haptics.selection();
      set({ statusNote: result.statusNote ?? `Opened ${result.navigation.screenName}` });
    } else if (result.card) {
      updateActionItem(itemId, {
        title: result.card.eyebrow || workingMeta.title,
        status: 'done',
        statusLabel: 'Updated',
        metricLabel: result.card.metricLabel,
        metricValue: result.card.metricValue,
        rows: (result.card.rows ?? []).slice(0, 4).map((r, idx) => ({
          id: r.id,
          label: r.label,
          value: r.value,
          progress: r.progress,
          highlight: idx === 0,
        })),
        collapsedTitle: result.card.eyebrow || workingMeta.title,
        collapsedSubtitle: result.card.metricValue || result.card.insight,
        route: result.card.action?.route,
      });
      set({ statusNote: result.statusNote ?? null });
    } else {
      updateActionItem(itemId, {
        status: 'done',
        statusLabel: 'Done',
        rows: [],
        collapsedTitle: workingMeta.title,
        collapsedSubtitle: result.replyText.slice(0, 48),
      });
      set({ statusNote: result.statusNote ?? null });
    }

    await speakThenListen(result.replyText, expectedSession);
  };

  const speakThenListen = async (
    text: string,
    expectedSession: number,
    options?: { stayConfirming?: boolean }
  ) => {
    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    if (get().isPaused) {
      set({ assistantCaption: text });
      return;
    }

    set({
      phase: options?.stayConfirming ? 'confirming' : 'speaking',
      assistantCaption: text,
    });

    await voiceEngine.speak(text, resolveConcreteLanguage(get().language), emitLevel);

    if (get().sessionId !== expectedSession || !get().liveOpen || get().isPaused) return;
    if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
      beginLiveListening(expectedSession);
    } else {
      beginLocalListening(expectedSession);
    }
  };

  const handleRemoteToolCall = (
    name: string,
    args: Record<string, unknown>,
    expectedSession: number
  ) => {
    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    const result = planFromRemoteToolCall(name, args);
    if (!result) return;

    const itemId = generateUUID();

    if (result.proposal) {
      const p = result.proposal;
      const item: LiveActionItem = {
        id: itemId,
        kind: kindFromProposal(p),
        title: p.title,
        status: 'confirming',
        statusLabel: 'Confirm to save',
        rows: p.details.map((d, idx) => ({
          id: `${itemId}-d-${idx}`,
          label: d.label,
          value: d.value,
          highlight: idx === 0,
        })),
        collapsedTitle: p.title,
        collapsedSubtitle: p.summary,
        route: p.targetRoute,
      };
      set((state) => ({
        actionItems: [...state.actionItems.slice(-3), item],
        pendingProposal: p,
        phase: 'confirming',
        assistantCaption: p.spokenConfirmation,
        statusNote: 'Confirmation required',
      }));
      haptics.warning();
      return;
    }

    if (result.connectorAction) {
      const action = result.connectorAction;
      useAiConnectorsStore.getState().setConnector(action.connectorId, action.connected);
      const item: LiveActionItem = {
        id: itemId,
        kind: 'connector',
        title: action.name,
        status: 'done',
        statusLabel: action.connected ? 'Connected' : 'Disconnected',
        rows: [
          {
            id: `${itemId}-conn`,
            label: action.name,
            value: action.connected ? 'Connected' : 'Disconnected',
            highlight: action.connected,
          },
        ],
        collapsedTitle: action.name,
        collapsedSubtitle: action.connected
          ? `${action.name} connected`
          : `${action.name} disconnected`,
      };
      set((state) => ({
        actionItems: [...state.actionItems.slice(-3), item],
        statusNote:
          result.statusNote ??
          (action.connected ? `Connected ${action.name}` : `Disconnected ${action.name}`),
      }));
      if (action.connected) {
        haptics.success();
      } else {
        haptics.tap();
      }
      return;
    }

    if (result.navigation) {
      const nav = result.navigation;
      if (navigateHandler) {
        navigateHandler(nav.route);
      }
      const item: LiveActionItem = {
        id: itemId,
        kind: 'navigation',
        title: nav.screenName,
        status: 'done',
        statusLabel: 'Ready',
        rows: [
          {
            id: `${itemId}-nav`,
            label: nav.screenName,
            value: 'Opened',
            highlight: true,
          },
        ],
        collapsedTitle: nav.screenName,
        collapsedSubtitle: `Opened ${nav.screenName}`,
        route: nav.route,
      };
      set((state) => ({
        actionItems: [...state.actionItems.slice(-3), item],
        statusNote: result.statusNote ?? `Opened ${nav.screenName}`,
      }));
      haptics.selection();
      return;
    }

    if (result.statusNote) {
      set({ statusNote: result.statusNote });
    }
  };

  return {
    chatSheetOpen: false,
    liveOpen: false,
    phase: 'idle',
    language: detectAutoVoiceLanguage(),
    userCaption: '',
    assistantCaption: '',
    statusNote: null,
    actionItems: [],
    pendingProposal: null,
    isExecuting: false,
    micSupported: true,
    micError: null,
    sessionId: 0,
    isMuted: false,
    isPaused: false,
    captionsVisible: true,
    backendMode: 'local_fallback',

    openChatSheet: () => {
      const state = get();
      if (state.liveOpen) {
        state.exitLiveSession();
      }
      haptics.tap();
      set({ chatSheetOpen: true });
    },

    closeChatSheet: () => {
      set({ chatSheetOpen: false });
    },

    startLiveSession: () => {
      const nextSession = get().sessionId + 1;
      const autoLang = detectAutoVoiceLanguage();
      const greeting = getGreetingForLanguage(autoLang);
      pendingLiveAssistantText = '';
      lastLiveUserText = '';

      voiceEngine.shutdown(emitLevel);
      haptics.press();

      set({
        chatSheetOpen: false,
        liveOpen: true,
        phase: 'entering',
        language: autoLang,
        userCaption: '',
        assistantCaption: greeting,
        statusNote: null,
        actionItems: [],
        pendingProposal: null,
        isExecuting: false,
        micSupported: isWebSpeechSupported(),
        micError: null,
        sessionId: nextSession,
        isMuted: false,
        isPaused: false,
        backendMode: 'connecting',
      });

      const liveCallbacks = {
        onLevel: emitLevel,
        onVad: (vadState: 'speech_start' | 'speech_end') => {
          if (get().sessionId !== nextSession || !get().liveOpen || get().isPaused) return;
          if (vadState === 'speech_start') {
            pendingLiveAssistantText = '';
            set({
              phase: get().pendingProposal ? 'confirming' : 'listening',
              micError: null,
            });
          }
        },
        onTranscriptPartial: (text: string) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          set({ userCaption: text });
        },
        onTranscriptFinal: (text: string) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          const clean = text.trim();
          if (!clean) return;
          lastLiveUserText = clean;
          set({ userCaption: clean });

          // Handle voice confirmation/cancellation locally even during live STT
          const pending = get().pendingProposal;
          if (pending) {
            const intent = classifyConfirmationUtterance(clean);
            if (intent === 'confirm') {
              void get().confirmPendingAction(navigateHandler ?? undefined);
              return;
            }
            if (intent === 'cancel') {
              void get().cancelPendingAction();
              return;
            }
          }
        },
        onAgentThinking: () => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          pendingLiveAssistantText = '';
          set({ phase: 'thinking' });
        },
        onAgentStep: (step: AgentStepEvent) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          const label = step.label || `Running ${step.tool}...`;
          set((state) => {
            const items = state.actionItems;
            const lastIdx = items.length - 1;
            if (lastIdx >= 0 && items[lastIdx].status === 'working') {
              const updated = [...items];
              updated[lastIdx] = {
                ...updated[lastIdx],
                statusLabel: label,
              };
              return { actionItems: updated, statusNote: label };
            }
            const workingItem: LiveActionItem = {
              id: generateUUID(),
              kind: 'general',
              title: 'peryfi.ai',
              status: 'working',
              statusLabel: label,
              rows: [],
            };
            return {
              actionItems: [...items.slice(-3), workingItem],
              statusNote: label,
            };
          });
        },
        onToolCall: (name: string, args: Record<string, unknown>) => {
          handleRemoteToolCall(name, args, nextSession);
        },
        onAssistantDelta: (delta: string) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          pendingLiveAssistantText += delta;
          set({
            phase: get().pendingProposal ? 'confirming' : 'speaking',
            assistantCaption: pendingLiveAssistantText,
          });
        },
        onAssistantFinal: (text: string) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          const finalText = text.trim() || pendingLiveAssistantText.trim();
          pendingLiveAssistantText = '';
          if (finalText) {
            set({ assistantCaption: finalText });
            if (lastLiveUserText) {
              useAiChatStore.getState().appendExchange(lastLiveUserText, finalText);
              lastLiveUserText = '';
            }
          }
        },
        onTtsDone: () => {
          if (get().sessionId !== nextSession || !get().liveOpen || get().isPaused) return;
          set({ phase: get().pendingProposal ? 'confirming' : 'listening' });
        },
        onInterrupted: () => {
          if (get().sessionId !== nextSession || !get().liveOpen || get().isPaused) return;
          pendingLiveAssistantText = '';
          set({ phase: get().pendingProposal ? 'confirming' : 'listening' });
        },
        onError: (message: string, recoverable: boolean) => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          if (!recoverable) {
            set({ backendMode: 'local_fallback', micError: message });
            beginLocalListening(nextSession);
          } else {
            set({ micError: message });
          }
        },
        onClose: () => {
          if (get().sessionId !== nextSession || !get().liveOpen) return;
          set({ backendMode: 'local_fallback' });
          if (!get().isPaused) {
            beginLocalListening(nextSession);
          }
        },
      };

      void (async () => {
        const mode = await voiceEngine.connectLiveBackend(liveCallbacks);
        if (get().sessionId !== nextSession || !get().liveOpen) {
          voiceEngine.disconnectBackend();
          return;
        }

        set({ backendMode: mode });

        if (mode === 'sarvam_live') {
          const fullSnapshot = await buildFullFinanceContextSnapshot();
          if (get().sessionId !== nextSession || !get().liveOpen) {
            voiceEngine.disconnectBackend();
            return;
          }
          voiceEngine.sendSessionStart(get().language, fullSnapshot);
          set({ phase: 'listening', assistantCaption: greeting });
          if (!get().isPaused) {
            beginLiveListening(nextSession);
          }
        } else {
          // Let the full-screen obsidian portal bloom open before speaking the local greeting.
          setTimeout(() => {
            if (get().sessionId !== nextSession || !get().liveOpen) return;
            void speakThenListen(greeting, nextSession);
          }, 320);
        }
      })();
    },

    interrupt: () => {
      if (!get().liveOpen) return;
      const nextSession = get().sessionId + 1;
      haptics.tap();
      pendingLiveAssistantText = '';

      if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
        voiceEngine.sendBargeIn();
        set({
          sessionId: nextSession,
          userCaption: '',
          micError: null,
          phase: get().pendingProposal ? 'confirming' : 'listening',
        });
        if (!get().isPaused) {
          beginLiveListening(nextSession);
        }
        return;
      }

      voiceEngine.interrupt(emitLevel);
      set({ sessionId: nextSession, userCaption: '', micError: null });
      if (!get().isPaused) {
        beginLocalListening(nextSession);
      }
    },

    submitUtterance: async (rawText, navigate) => {
      const text = rawText.trim();
      if (!text) return;

      const execNav = navigate ?? navigateHandler ?? undefined;
      const currentProposal = get().pendingProposal;
      const nextSession = get().sessionId + 1;
      pendingLiveAssistantText = '';
      lastLiveUserText = text;
      set({ sessionId: nextSession, userCaption: text, micError: null });

      // Handle confirmation/cancellation locally when a money proposal awaits approval.
      if (currentProposal) {
        const intent = classifyConfirmationUtterance(text);
        if (intent === 'confirm') {
          await get().confirmPendingAction(execNav);
          return;
        }
        if (intent === 'cancel') {
          await get().cancelPendingAction();
          return;
        }
      }

      // Live Sarvam mode: forward via WS; instant local fallback if WS dropped.
      if (get().backendMode === 'sarvam_live') {
        const fullSnapshot = await buildFullFinanceContextSnapshot();
        if (get().sessionId !== nextSession || !get().liveOpen) return;
        const sent = voiceEngine.sendUtterance(text, get().language, fullSnapshot);
        if (sent) {
          set({ phase: 'thinking' });
          return;
        }
        set({ backendMode: 'local_fallback' });
      }

      voiceEngine.interrupt(emitLevel);
      await runLocalTurn(text, nextSession, execNav);
    },

    confirmPendingAction: async (navigate) => {
      const proposal = get().pendingProposal;
      if (!proposal || get().isExecuting) return;

      const execNav = navigate ?? navigateHandler ?? undefined;
      const nextSession = get().sessionId + 1;
      const currentItems = get().actionItems;
      const activeId = currentItems[currentItems.length - 1]?.id;

      voiceEngine.interrupt(emitLevel);
      set({
        sessionId: nextSession,
        isExecuting: true,
        phase: 'thinking',
        statusNote: `Saving ${proposal.title}...`,
      });
      if (activeId) {
        updateActionItem(activeId, { status: 'working', statusLabel: 'Saving...' });
      }

      const outcome = await executeMoneyProposal(proposal);

      if (get().sessionId !== nextSession) return;

      if (outcome.ok) {
        haptics.success();
      } else {
        haptics.error();
      }

      useAiChatStore.getState().appendExchange(
        `Confirm ${proposal.title}`,
        outcome.spokenResult
      );

      if (activeId) {
        updateActionItem(activeId, {
          status: outcome.ok ? 'done' : 'cancelled',
          statusLabel: outcome.ok ? 'Saved' : 'Failed',
          collapsedSubtitle: outcome.statusNote,
          route: outcome.navigateTo ?? proposal.targetRoute,
        });
      }

      set({
        pendingProposal: null,
        isExecuting: false,
        statusNote: outcome.statusNote,
      });

      if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
        const freshContext = await buildFullFinanceContextSnapshot();
        voiceEngine.sendApproval(outcome.ok, outcome.spokenResult, freshContext);
      }

      if (outcome.ok && outcome.navigateTo && execNav) {
        execNav(outcome.navigateTo);
      }

      if (get().liveOpen) {
        await speakThenListen(outcome.spokenResult, nextSession);
      }
    },

    cancelPendingAction: async () => {
      const proposal = get().pendingProposal;
      if (!proposal) return;

      const nextSession = get().sessionId + 1;
      const currentItems = get().actionItems;
      const activeId = currentItems[currentItems.length - 1]?.id;

      voiceEngine.interrupt(emitLevel);
      haptics.tap();

      if (activeId) {
        updateActionItem(activeId, {
          status: 'cancelled',
          statusLabel: 'Cancelled',
          collapsedSubtitle: 'No changes made',
        });
      }

      const msg = 'Okay, cancelled — nothing was changed.';
      useAiChatStore.getState().appendExchange('Cancel', msg);

      set({
        sessionId: nextSession,
        pendingProposal: null,
        isExecuting: false,
        statusNote: 'Cancelled',
      });

      if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
        const freshContext = await buildFullFinanceContextSnapshot();
        voiceEngine.sendApproval(false, 'User cancelled the proposal — nothing was changed.', freshContext);
      }

      if (get().liveOpen) {
        await speakThenListen(msg, nextSession);
      }
    },

    setLanguage: (lang) => {
      haptics.selection();
      const nextSession = get().sessionId + 1;
      const isLive = get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected();
      set({ language: lang, sessionId: nextSession });

      if (isLive) {
        voiceEngine.sendLanguageConfig(lang);
        return;
      }

      const wasListening =
        get().liveOpen &&
        !get().isPaused &&
        (get().phase === 'listening' || get().phase === 'confirming');
      if (wasListening) {
        beginLocalListening(nextSession);
      }
    },

    setPendingProposal: (proposal) => {
      set({ pendingProposal: proposal });
    },

    toggleMute: () => {
      const nextMuted = !get().isMuted;
      haptics.selection();
      voiceEngine.setMuted(nextMuted);
      set({ isMuted: nextMuted });

      if (!get().liveOpen || get().isPaused) return;
      if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
        // Live PCM stream stays open and gates frames internally on muted flag.
        return;
      }

      const nextSession = get().sessionId + 1;
      set({ sessionId: nextSession });
      if (nextMuted) {
        emitLevel(0);
      } else {
        beginLocalListening(nextSession);
      }
    },

    togglePause: () => {
      const nextPaused = !get().isPaused;
      haptics.selection();
      voiceEngine.setPaused(nextPaused);
      const nextSession = get().sessionId + 1;

      if (nextPaused) {
        emitLevel(0);
        set({ isPaused: true, sessionId: nextSession, micError: null });
        return;
      }

      set({ isPaused: false, sessionId: nextSession, micError: null });
      if (!get().liveOpen) return;

      if (get().backendMode === 'sarvam_live' && voiceEngine.isLiveConnected()) {
        beginLiveListening(nextSession);
      } else {
        beginLocalListening(nextSession);
      }
    },

    toggleCaptions: () => {
      haptics.selection();
      set((state) => ({ captionsVisible: !state.captionsVisible }));
    },

    exitLiveSession: () => {
      const nextSession = get().sessionId + 1;
      pendingLiveAssistantText = '';
      lastLiveUserText = '';
      voiceEngine.shutdown(emitLevel);
      haptics.tap();
      set({
        sessionId: nextSession,
        phase: 'exiting',
        micError: null,
        isMuted: false,
        isPaused: false,
      });
    },

    finishExit: () => {
      set({
        liveOpen: false,
        phase: 'idle',
        userCaption: '',
        assistantCaption: '',
        statusNote: null,
        actionItems: [],
        pendingProposal: null,
        isExecuting: false,
        micError: null,
        isMuted: false,
        isPaused: false,
        backendMode: 'local_fallback',
      });
    },
  };
});
