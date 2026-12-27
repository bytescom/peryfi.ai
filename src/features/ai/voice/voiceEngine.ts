import { Platform } from 'react-native';
import { getFastApiBaseUrl, isAiBackendAvailable } from '@/lib/aiClient';
import { getAuthSession } from '@/lib/supabase';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface GlobalWithSpeech {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  speechSynthesis?: SpeechSynthesis;
}

export interface ListeningCallbacks {
  language: string;
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onLevel: (level: number) => void;
  onError: (message: string | null) => void;
}

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as GlobalWithSpeech;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isWebSpeechSupported(): boolean {
  return getSpeechCtor() !== null;
}

class VoiceEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private levelRafId: number | null = null;
  private speakTimer: ReturnType<typeof setInterval> | null = null;
  private speakResolve: (() => void) | null = null;
  private ws: WebSocket | null = null;
  private active = false;

  /** Best-effort connection to optional FastAPI `/ws/voice` when configured. */
  async connectBackendIfAvailable(): Promise<void> {
    if (Platform.OS !== 'web' || !isAiBackendAvailable() || this.ws) return;
    try {
      const session = await getAuthSession();
      const token = session?.access_token ?? '';
      const httpBase = getFastApiBaseUrl();
      const wsBase = httpBase.replace(/^http/i, 'ws');
      const query = token ? `?token=${encodeURIComponent(token)}` : '';
      const socket = new WebSocket(`${wsBase}/ws/voice${query}`);
      socket.onerror = () => {
        try {
          socket.close();
        } catch {
          // ignore
        }
        if (this.ws === socket) this.ws = null;
      };
      socket.onclose = () => {
        if (this.ws === socket) this.ws = null;
      };
      this.ws = socket;
    } catch {
      this.ws = null;
    }
  }

  disconnectBackend(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private stopMicMeter(): void {
    if (this.levelRafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.levelRafId);
      }
      this.levelRafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.mediaStream = null;
    }
    if (this.audioContext) {
      try {
        void this.audioContext.close();
      } catch {
        // ignore
      }
      this.audioContext = null;
    }
  }

  private stopSpeakTimer(): void {
    if (this.speakTimer) {
      clearInterval(this.speakTimer);
      this.speakTimer = null;
    }
  }

  private startSimulatedLevel(
    onLevel: (level: number) => void,
    amplitude: number,
    speed: number
  ): void {
    this.stopSpeakTimer();
    let tick = 0;
    this.speakTimer = setInterval(() => {
      tick += speed;
      const base = 0.25 + 0.5 * Math.abs(Math.sin(tick)) + 0.25 * Math.abs(Math.cos(tick * 2.1));
      onLevel(Math.min(1, base * amplitude));
    }, 65);
  }

  private async startWebMicMeter(onLevel: (level: number) => void): Promise<void> {
    if (
      Platform.OS !== 'web' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.startSimulatedLevel(onLevel, 0.42, 0.24);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.mediaStream = stream;
      const w = window as unknown as GlobalWithSpeech;
      const AudioCtx = w.AudioContext ?? w.webkitAudioContext;
      if (!AudioCtx) {
        this.startSimulatedLevel(onLevel, 0.42, 0.24);
        return;
      }

      const ctx = new AudioCtx();
      this.audioContext = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const sample = () => {
        if (!this.active || !this.audioContext) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const level = Math.min(1, rms * 4.6);
        onLevel(level);
        this.levelRafId = requestAnimationFrame(sample);
      };
      sample();
    } catch {
      this.startSimulatedLevel(onLevel, 0.35, 0.2);
    }
  }

  startListening(callbacks: ListeningCallbacks): boolean {
    this.interrupt(callbacks.onLevel);
    this.active = true;

    const SpeechCtor = getSpeechCtor();
    if (!SpeechCtor) {
      callbacks.onError(
        Platform.OS === 'web'
          ? 'Browser voice capture unavailable. Tap the keyboard icon to type.'
          : 'Live mic STT requires a native dev build. Tap the keyboard icon to talk.'
      );
      this.startSimulatedLevel(callbacks.onLevel, 0.32, 0.18);
      return false;
    }

    callbacks.onError(null);
    void this.startWebMicMeter(callbacks.onLevel);

    try {
      const rec = new SpeechCtor();
      rec.lang = callbacks.language;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let committed = false;

      rec.onresult = (event) => {
        if (!this.active) return;
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const transcript = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += transcript;
          } else {
            interim += transcript;
          }
        }
        if (interim.trim()) {
          callbacks.onInterimTranscript(interim.trim());
        }
        if (finalText.trim() && !committed) {
          committed = true;
          this.stopListeningOnly();
          callbacks.onFinalTranscript(finalText.trim());
        }
      };

      rec.onerror = (event) => {
        if (!this.active) return;
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          callbacks.onError('Microphone permission denied. Tap the keyboard icon to type.');
        } else {
          callbacks.onError(`Mic issue (${event.error}). Try speaking again or type.`);
        }
      };

      rec.onend = () => {
        if (this.recognition === rec) {
          this.recognition = null;
        }
      };

      this.recognition = rec;
      rec.start();
      return true;
    } catch {
      callbacks.onError('Could not start microphone. Tap the keyboard icon to type.');
      return false;
    }
  }

  private stopListeningOnly(): void {
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      try {
        rec.onend = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    this.stopMicMeter();
    this.stopSpeakTimer();
  }

  /** Speaks text using Web Speech Synthesis (matching language) with cadence level callbacks. */
  async speak(
    text: string,
    language: string,
    onLevel: (level: number) => void
  ): Promise<void> {
    this.interrupt(onLevel);
    this.active = true;

    const clean = text.trim();
    if (!clean) {
      onLevel(0);
      return;
    }

    const durationFallback = Math.min(4800, Math.max(1200, clean.length * 52));
    this.startSimulatedLevel(onLevel, 0.85, 0.44);

    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      await new Promise<void>((resolve) => {
        this.speakResolve = resolve;
        setTimeout(() => {
          if (this.speakResolve === resolve) {
            this.speakResolve = null;
            this.stopSpeakTimer();
            onLevel(0);
            resolve();
          }
        }, durationFallback);
      });
      return;
    }

    const synth = (window as unknown as GlobalWithSpeech).speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      await new Promise<void>((resolve) => {
        this.speakResolve = resolve;
        setTimeout(() => {
          if (this.speakResolve === resolve) {
            this.speakResolve = null;
            this.stopSpeakTimer();
            onLevel(0);
            resolve();
          }
        }, durationFallback);
      });
      return;
    }

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (this.speakResolve === finish) {
          this.speakResolve = null;
        }
        this.stopSpeakTimer();
        onLevel(0);
        resolve();
      };
      this.speakResolve = finish;

      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = language;
        utterance.rate = 1.02;
        utterance.pitch = 1.05;

        const voices = synth.getVoices?.() ?? [];
        const langLower = language.toLowerCase();
        const prefix = langLower.split('-')[0];
        const exactVoice = voices.find((v) => v.lang.toLowerCase() === langLower);
        const prefixVoice = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
        if (exactVoice ?? prefixVoice) {
          utterance.voice = exactVoice ?? prefixVoice ?? null;
        }

        utterance.onend = finish;
        utterance.onerror = finish;
        synth.speak(utterance);

        // Safety timer in case browser suppresses `onend`
        setTimeout(finish, Math.max(durationFallback + 1800, 6000));
      } catch {
        setTimeout(finish, durationFallback);
      }
    });
  }

  /** Immediately stops TTS playback, recognition, mic meter, and timers (barge-in). */
  interrupt(onLevel?: (level: number) => void): void {
    this.active = false;
    this.stopListeningOnly();

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const synth = (window as unknown as GlobalWithSpeech).speechSynthesis;
      if (synth) {
        try {
          synth.cancel();
        } catch {
          // ignore
        }
      }
    }

    if (this.speakResolve) {
      const resolve = this.speakResolve;
      this.speakResolve = null;
      resolve();
    }

    if (onLevel) {
      onLevel(0);
    }
  }

  shutdown(onLevel?: (level: number) => void): void {
    this.interrupt(onLevel);
    this.disconnectBackend();
  }
}

export const voiceEngine = new VoiceEngine();
