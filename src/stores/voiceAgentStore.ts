import { create } from 'zustand';
import {
  classifyConfirmationUtterance,
  executeMoneyProposal,
  getGreetingForLanguage,
  planAgentTurn,
  type AgentMoneyProposal,
} from '@/features/ai/agent/agentEngine';
import type { VoiceMascotState } from '@/features/ai/components/PeryfiMascot3D';
import { isWebSpeechSupported, voiceEngine } from '@/features/ai/voice/voiceEngine';
import { useAiChatStore } from '@/stores/aiChatStore';
import { haptics } from '@/utils/haptics';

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

interface VoiceAgentState {
  chatSheetOpen: boolean;
  liveOpen: boolean;
  phase: VoiceMascotState;
  language: string;
  userCaption: string;
  assistantCaption: string;
  statusNote: string | null;
  pendingProposal: AgentMoneyProposal | null;
  isExecuting: boolean;
  micSupported: boolean;
  micError: string | null;
  sessionId: number;
  openChatSheet: () => void;
  closeChatSheet: () => void;
  startLiveSession: () => void;
  interrupt: () => void;
  submitUtterance: (text: string, navigate?: (route: string) => void) => Promise<void>;
  confirmPendingAction: (navigate?: (route: string) => void) => Promise<void>;
  cancelPendingAction: () => Promise<void>;
  setLanguage: (lang: string) => void;
  setPendingProposal: (proposal: AgentMoneyProposal | null) => void;
  exitLiveSession: () => void;
  finishExit: () => void;
}

export const useVoiceAgentStore = create<VoiceAgentState>((set, get) => {
  const beginListening = (expectedSession: number) => {
    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    const { language, pendingProposal } = get();
    set({
      phase: pendingProposal ? 'confirming' : 'listening',
      micSupported: isWebSpeechSupported(),
      micError: null,
    });

    voiceEngine.startListening({
      language,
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

  const speakThenListen = async (
    text: string,
    expectedSession: number,
    options?: { stayConfirming?: boolean }
  ) => {
    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    set({
      phase: options?.stayConfirming ? 'confirming' : 'speaking',
      assistantCaption: text,
    });

    await voiceEngine.speak(text, get().language, emitLevel);

    if (get().sessionId !== expectedSession || !get().liveOpen) return;
    beginListening(expectedSession);
  };

  return {
    chatSheetOpen: false,
    liveOpen: false,
    phase: 'idle',
    language: 'en-IN',
    userCaption: '',
    assistantCaption: '',
    statusNote: null,
    pendingProposal: null,
    isExecuting: false,
    micSupported: true,
    micError: null,
    sessionId: 0,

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
      const greeting = getGreetingForLanguage(get().language);

      voiceEngine.shutdown(emitLevel);
      void voiceEngine.connectBackendIfAvailable();
      haptics.press();

      set({
        chatSheetOpen: false,
        liveOpen: true,
        phase: 'entering',
        userCaption: '',
        assistantCaption: greeting,
        statusNote: null,
        pendingProposal: null,
        isExecuting: false,
        micSupported: isWebSpeechSupported(),
        micError: null,
        sessionId: nextSession,
      });

      // Let the 3D mascot fly out of the button and land before speaking the greeting.
      setTimeout(() => {
        if (get().sessionId !== nextSession || !get().liveOpen) return;
        void speakThenListen(greeting, nextSession);
      }, 360);
    },

    interrupt: () => {
      if (!get().liveOpen) return;
      const nextSession = get().sessionId + 1;
      haptics.tap();
      voiceEngine.interrupt(emitLevel);
      set({ sessionId: nextSession, userCaption: '', micError: null });
      beginListening(nextSession);
    },

    submitUtterance: async (rawText, navigate) => {
      const text = rawText.trim();
      if (!text) return;

      const execNav = navigate ?? navigateHandler ?? undefined;
      const currentProposal = get().pendingProposal;
      const nextSession = get().sessionId + 1;
      voiceEngine.interrupt(emitLevel);
      set({ sessionId: nextSession, userCaption: text, micError: null });

      // Handle voice confirmation/cancellation when a money proposal awaits approval.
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

      set({ phase: 'thinking', statusNote: 'Thinking...' });

      const aiChat = useAiChatStore.getState();
      const activeThread = aiChat.threads.find((t) => t.id === aiChat.activeThreadId);

      const result = await planAgentTurn(text, {
        mode: aiChat.mode,
        history: activeThread?.messages ?? [],
      });

      if (get().sessionId !== nextSession || !get().liveOpen) return;

      // Save exchange into the unified chat history.
      useAiChatStore.getState().appendExchange(text, result.replyText, {
        card: result.card,
        followUps: result.followUps,
      });

      if (result.navigation && execNav) {
        set({ statusNote: `Opening ${result.navigation.screenName}...` });
        execNav(result.navigation.route);
        haptics.selection();
        set({ statusNote: result.statusNote ?? `Opened ${result.navigation.screenName}` });
      } else if (result.statusNote) {
        set({ statusNote: result.statusNote });
      } else {
        set({ statusNote: null });
      }

      if (result.proposal) {
        set({
          pendingProposal: result.proposal,
          phase: 'confirming',
          assistantCaption: result.proposal.spokenConfirmation,
          statusNote: 'Confirmation required',
        });
        haptics.warning();
        await speakThenListen(result.proposal.spokenConfirmation, nextSession, {
          stayConfirming: true,
        });
        return;
      }

      await speakThenListen(result.replyText, nextSession);
    },

    confirmPendingAction: async (navigate) => {
      const proposal = get().pendingProposal;
      if (!proposal || get().isExecuting) return;

      const execNav = navigate ?? navigateHandler ?? undefined;
      const nextSession = get().sessionId + 1;
      voiceEngine.interrupt(emitLevel);
      set({
        sessionId: nextSession,
        isExecuting: true,
        phase: 'thinking',
        statusNote: `Applying: ${proposal.title}...`,
      });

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

      set({
        pendingProposal: null,
        isExecuting: false,
        statusNote: outcome.statusNote,
      });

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
      voiceEngine.interrupt(emitLevel);
      haptics.tap();

      const msg = 'Okay, cancelled — nothing was changed.';
      useAiChatStore.getState().appendExchange('Cancel', msg);

      set({
        sessionId: nextSession,
        pendingProposal: null,
        isExecuting: false,
        statusNote: 'Cancelled',
      });

      if (get().liveOpen) {
        await speakThenListen(msg, nextSession);
      }
    },

    setLanguage: (lang) => {
      haptics.selection();
      const wasListening = get().liveOpen && (get().phase === 'listening' || get().phase === 'confirming');
      const nextSession = get().sessionId + 1;
      set({ language: lang, sessionId: nextSession });
      if (wasListening) {
        beginListening(nextSession);
      }
    },

    setPendingProposal: (proposal) => {
      set({ pendingProposal: proposal });
    },

    exitLiveSession: () => {
      const nextSession = get().sessionId + 1;
      voiceEngine.shutdown(emitLevel);
      haptics.tap();
      set({
        sessionId: nextSession,
        phase: 'exiting',
        micError: null,
      });
    },

    finishExit: () => {
      set({
        liveOpen: false,
        phase: 'idle',
        userCaption: '',
        assistantCaption: '',
        statusNote: null,
        pendingProposal: null,
        isExecuting: false,
        micError: null,
      });
    },
  };
});
