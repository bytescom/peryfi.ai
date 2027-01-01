import { Platform } from 'react-native';
import {
  getFastApiBaseUrl,
  isAiBackendAvailable,
  type FinanceContextSnapshot,
} from '@/lib/aiClient';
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

interface GlobalWithAudio {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  speechSynthesis?: SpeechSynthesis;
}

export type VoiceBackendMode = 'sarvam_live' | 'local_fallback';

export interface ListeningCallbacks {
  language: string;
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onLevel: (level: number) => void;
  onError: (message: string | null) => void;
}

export interface AgentStepEvent {
  tool: string;
  label: string;
  status: 'running' | 'done';
}

export interface LiveBackendCallbacks {
  onVad?: (state: 'speech_start' | 'speech_end') => void;
  onTranscriptPartial?: (text: string) => void;
  onTranscriptFinal?: (text: string, language?: string) => void;
  onAgentThinking?: () => void;
  onAgentStep?: (step: AgentStepEvent) => void;
  onToolCall?: (name: string, args: Record<string, unknown>) => void;
  onAssistantDelta?: (text: string) => void;
  onAssistantFinal?: (text: string) => void;
  onTtsDone?: () => void;
  onInterrupted?: () => void;
  onError?: (message: string, recoverable: boolean) => void;
  onClose?: () => void;
  onLevel: (level: number) => void;
}

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600; // ~100ms at 16kHz
const HANDSHAKE_TIMEOUT_MS = 3000;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as GlobalWithAudio;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isWebSpeechSupported(): boolean {
  return getSpeechCtor() !== null;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as GlobalWithAudio;
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function downsampleBuffer(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (inputRate === targetRate || input.length === 0) {
    return input;
  }
  const ratio = inputRate / targetRate;
  const outLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const left = Math.floor(pos);
    const right = Math.min(left + 1, input.length - 1);
    const frac = pos - left;
    output[i] = input[left] * (1 - frac) + input[right] * frac;
  }
  return output;
}

function floatToPcm16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return pcm;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return '';
}

function base64ToArrayBuffer(b64: string): ArrayBuffer | null {
  if (typeof atob !== 'function') return null;
  try {
    const cleaned = b64.includes(',') ? b64.split(',')[1] : b64;
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

interface QueuedTtsBuffer {
  seq: number;
  buffer: AudioBuffer;
}

class VoiceEngine {
  // Local fallback state
  private recognition: SpeechRecognitionLike | null = null;
  private meterAudioContext: AudioContext | null = null;
  private meterMediaStream: MediaStream | null = null;
  private levelRafId: number | null = null;
  private speakTimer: ReturnType<typeof setInterval> | null = null;
  private speakResolve: (() => void) | null = null;

  // Live backend WS state
  private ws: WebSocket | null = null;
  private liveCallbacks: LiveBackendCallbacks | null = null;
  private liveReady = false;
  private liveGeneration = 0;

  // Live PCM mic streaming state
  private streamAudioContext: AudioContext | null = null;
  private streamMediaStream: MediaStream | null = null;
  private streamSource: MediaStreamAudioSourceNode | null = null;
  private streamProcessor: ScriptProcessorNode | null = null;
  private streamZeroGain: GainNode | null = null;
  private pcmBuffer: Float32Array[] = [];
  private pcmBufferedCount = 0;

  // Live TTS playback queue state
  private playbackContext: AudioContext | null = null;
  private playbackAnalyser: AnalyserNode | null = null;
  private playbackRafId: number | null = null;
  private currentTtsSource: AudioBufferSourceNode | null = null;
  private ttsQueue: QueuedTtsBuffer[] = [];
  private ttsNextSeq = 0;
  private ttsPendingDecode = 0;
  private ttsStreamEnded = false;
  private ttsPlaybackToken = 0;
  private isPlayingTts = false;

  // Global mode flags
  private active = false;
  private muted = false;
  private paused = false;

  isLiveConnected(): boolean {
    return Boolean(this.liveReady && this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  private sendJson(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Connects to `${wsBase}/ws/voice?token=${jwt}` with a 3s handshake timeout.
   * Resolves `'sarvam_live'` only if server replies `ready` with `mode === 'sarvam_live'`.
   */
  async connectLiveBackend(callbacks: LiveBackendCallbacks): Promise<VoiceBackendMode> {
    this.disconnectBackend();

    if (typeof WebSocket === 'undefined' || !isAiBackendAvailable()) {
      return 'local_fallback';
    }

    const gen = ++this.liveGeneration;
    this.liveCallbacks = callbacks;

    let token = '';
    try {
      const session = await getAuthSession();
      token = session?.access_token ?? '';
    } catch {
      token = '';
    }

    if (gen !== this.liveGeneration) {
      return 'local_fallback';
    }

    const httpBase = getFastApiBaseUrl();
    const wsBase = httpBase.replace(/^http/i, 'ws');
    const query = token ? `?token=${encodeURIComponent(token)}` : '';

    return await new Promise<VoiceBackendMode>((resolve) => {
      let settled = false;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      let socket: WebSocket | null = null;

      const finishHandshake = (mode: VoiceBackendMode) => {
        if (settled) return;
        settled = true;
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (mode !== 'sarvam_live') {
          this.liveReady = false;
          if (socket) {
            try {
              socket.onopen = null;
              socket.onmessage = null;
              socket.onerror = null;
              socket.onclose = null;
              socket.close();
            } catch {
              // ignore
            }
          }
          if (this.ws === socket) {
            this.ws = null;
          }
        }
        resolve(mode);
      };

      timeoutId = setTimeout(() => {
        finishHandshake('local_fallback');
      }, HANDSHAKE_TIMEOUT_MS);

      try {
        socket = new WebSocket(`${wsBase}/ws/voice${query}`);
      } catch {
        finishHandshake('local_fallback');
        return;
      }

      this.ws = socket;

      socket.onmessage = (event) => {
        if (gen !== this.liveGeneration) return;
        if (typeof event.data !== 'string') return;

        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (!settled) {
          if (type === 'ready') {
            if (msg.mode === 'sarvam_live') {
              this.liveReady = true;
              finishHandshake('sarvam_live');
            } else {
              finishHandshake('local_fallback');
            }
            return;
          }
          if (type === 'error') {
            finishHandshake('local_fallback');
            return;
          }
          return;
        }

        this.handleServerMessage(msg, callbacks);
      };

      socket.onerror = () => {
        if (gen !== this.liveGeneration) return;
        if (!settled) {
          finishHandshake('local_fallback');
        } else {
          callbacks.onError?.('Voice connection lost. Switching to offline mode.', true);
        }
      };

      socket.onclose = () => {
        if (gen !== this.liveGeneration) return;
        const wasReady = this.liveReady;
        this.liveReady = false;
        if (this.ws === socket) {
          this.ws = null;
        }
        if (!settled) {
          finishHandshake('local_fallback');
        } else if (wasReady) {
          this.stopLiveAudioStream();
          this.stopTtsPlayback(callbacks.onLevel);
          callbacks.onClose?.();
        }
      };
    });
  }

  private handleServerMessage(
    msg: Record<string, unknown>,
    callbacks: LiveBackendCallbacks
  ): void {
    const type = typeof msg.type === 'string' ? msg.type : '';

    switch (type) {
      case 'vad': {
        const raw = msg.event ?? msg.state ?? msg.vad ?? msg.status;
        if (raw === 'speech_start') {
          // True full-duplex barge-in: cut TTS playback immediately on speech onset.
          this.stopTtsPlayback(callbacks.onLevel);
          callbacks.onVad?.('speech_start');
        } else if (raw === 'speech_end') {
          callbacks.onVad?.('speech_end');
        }
        break;
      }
      case 'transcript.partial': {
        const text = typeof msg.text === 'string' ? msg.text : String(msg.transcript ?? '');
        if (text) callbacks.onTranscriptPartial?.(text);
        break;
      }
      case 'transcript.final': {
        const text = typeof msg.text === 'string' ? msg.text : String(msg.transcript ?? '');
        if (text) callbacks.onTranscriptFinal?.(text, typeof msg.language === 'string' ? msg.language : undefined);
        break;
      }
      case 'agent.thinking': {
        callbacks.onAgentThinking?.();
        break;
      }
      case 'agent.step': {
        const tool = typeof msg.tool === 'string' ? msg.tool : '';
        const label = typeof msg.label === 'string' ? msg.label : '';
        const status = msg.status === 'done' ? 'done' : 'running';
        if (tool || label) {
          callbacks.onAgentStep?.({ tool, label, status });
        }
        break;
      }
      case 'tool_call': {
        const name = typeof msg.name === 'string' ? msg.name : '';
        let args: Record<string, unknown> = {};
        if (msg.arguments && typeof msg.arguments === 'object' && !Array.isArray(msg.arguments)) {
          args = msg.arguments as Record<string, unknown>;
        } else if (typeof msg.arguments === 'string') {
          try {
            const parsed = JSON.parse(msg.arguments);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              args = parsed as Record<string, unknown>;
            }
          } catch {
            args = {};
          }
        }
        if (name) callbacks.onToolCall?.(name, args);
        break;
      }
      case 'assistant.delta': {
        const delta =
          typeof msg.text === 'string'
            ? msg.text
            : typeof msg.delta === 'string'
              ? msg.delta
              : '';
        if (delta) callbacks.onAssistantDelta?.(delta);
        break;
      }
      case 'assistant.final': {
        const text =
          typeof msg.text === 'string'
            ? msg.text
            : typeof msg.content === 'string'
              ? msg.content
              : '';
        callbacks.onAssistantFinal?.(text);
        break;
      }
      case 'tts.audio': {
        if (this.paused) break;
        const b64 = typeof msg.audio === 'string' ? msg.audio : '';
        if (!b64) break;
        const seq = typeof msg.seq === 'number' ? msg.seq : this.ttsNextSeq++;
        const buf = base64ToArrayBuffer(b64);
        if (buf) {
          this.ttsStreamEnded = false;
          void this.enqueueTtsAudio(buf, seq, callbacks);
        }
        break;
      }
      case 'tts.done': {
        this.ttsStreamEnded = true;
        this.maybeFinishTts(callbacks);
        break;
      }
      case 'interrupted': {
        this.stopTtsPlayback(callbacks.onLevel);
        callbacks.onInterrupted?.();
        break;
      }
      case 'pong': {
        break;
      }
      case 'error': {
        const message =
          typeof msg.message === 'string' ? msg.message : 'Voice backend error occurred.';
        const recoverable = typeof msg.recoverable === 'boolean' ? msg.recoverable : true;
        callbacks.onError?.(message, recoverable);
        break;
      }
      default:
        break;
    }
  }

  sendSessionStart(
    language: string,
    financeContext?: FinanceContextSnapshot,
    model?: string
  ): boolean {
    const payload: Record<string, unknown> = {
      type: 'session.start',
      language,
      sample_rate: TARGET_SAMPLE_RATE,
      format: 'pcm16',
    };
    if (financeContext) {
      payload.finance_context = financeContext;
    }
    if (model) {
      payload.model = model;
    }
    return this.sendJson(payload);
  }

  sendUtterance(
    text: string,
    language: string,
    financeContext?: FinanceContextSnapshot,
    model?: string
  ): boolean {
    if (!this.isLiveConnected()) return false;
    const payload: Record<string, unknown> = {
      type: 'utterance',
      text,
      language,
    };
    if (financeContext) {
      payload.finance_context = financeContext;
    }
    if (model) {
      payload.model = model;
    }
    return this.sendJson(payload);
  }

  sendBargeIn(): void {
    this.stopTtsPlayback(this.liveCallbacks?.onLevel);
    if (this.isLiveConnected()) {
      this.sendJson({ type: 'barge_in' });
    }
  }

  sendLanguageConfig(language: string, model?: string): void {
    if (this.isLiveConnected()) {
      const payload: Record<string, unknown> = { type: 'config', language };
      if (model) {
        payload.model = model;
      }
      this.sendJson(payload);
    }
  }

  sendApproval(
    approved: boolean,
    resultSummary: string,
    financeContext?: FinanceContextSnapshot
  ): boolean {
    if (!this.isLiveConnected()) return false;
    const payload: Record<string, unknown> = {
      type: 'approval',
      approved,
      result_summary: resultSummary,
    };
    if (financeContext) {
      payload.finance_context = financeContext;
    }
    return this.sendJson(payload);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.pcmBuffer = [];
      this.pcmBufferedCount = 0;
      if (this.recognition) {
        this.stopListeningOnly();
      }
      if (!this.isPlayingTts && this.liveCallbacks) {
        this.liveCallbacks.onLevel(0);
      }
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.stopLiveAudioStream();
      this.stopTtsPlayback(this.liveCallbacks?.onLevel);
      this.stopListeningOnly();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const synth = (window as unknown as GlobalWithAudio).speechSynthesis;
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
    }
  }

  /**
   * Starts capturing 16kHz PCM16 mono audio frames from Web AudioContext
   * (`ScriptProcessorNode` downsampling from native rate to 16kHz, ~100ms chunks)
   * and streaming them over the live WebSocket while emitting RMS voiceLevel (0..1).
   */
  async startLiveAudioStream(
    onLevel: (level: number) => void,
    onError?: (message: string) => void
  ): Promise<boolean> {
    this.stopLiveAudioStream();

    if (this.paused || !this.isLiveConnected()) {
      return false;
    }

    if (Platform.OS !== 'web') {
      onError?.('Microphone streaming is unavailable in this build.');
      return false;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      onError?.('Browser microphone capture unavailable.');
      return false;
    }

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      onError?.('Web Audio API unavailable in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (this.paused || !this.isLiveConnected()) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        return false;
      }

      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // ignore autoplay gate errors
        }
      }

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0;

      this.streamMediaStream = stream;
      this.streamAudioContext = ctx;
      this.streamSource = source;
      this.streamProcessor = processor;
      this.streamZeroGain = zeroGain;
      this.pcmBuffer = [];
      this.pcmBufferedCount = 0;

      processor.onaudioprocess = (event) => {
        if (this.paused || !this.isLiveConnected()) return;

        const input = event.inputBuffer.getChannelData(0);
        if (this.muted) {
          if (!this.isPlayingTts) {
            onLevel(0);
          }
          return;
        }

        // Compute RMS voiceLevel when mic is active (don't overwrite TTS RMS while playing)
        let sumSq = 0;
        for (let i = 0; i < input.length; i += 1) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, input.length));
        if (!this.isPlayingTts) {
          onLevel(Math.min(1, rms * 5.2));
        }

        const downsampled = downsampleBuffer(input, ctx.sampleRate, TARGET_SAMPLE_RATE);
        if (downsampled.length === 0) return;

        this.pcmBuffer.push(downsampled);
        this.pcmBufferedCount += downsampled.length;

        while (this.pcmBufferedCount >= CHUNK_SAMPLES) {
          const chunk = new Float32Array(CHUNK_SAMPLES);
          let written = 0;
          while (written < CHUNK_SAMPLES && this.pcmBuffer.length > 0) {
            const head = this.pcmBuffer[0];
            const take = Math.min(head.length, CHUNK_SAMPLES - written);
            chunk.set(head.subarray(0, take), written);
            written += take;
            if (take === head.length) {
              this.pcmBuffer.shift();
            } else {
              this.pcmBuffer[0] = head.subarray(take);
            }
          }
          this.pcmBufferedCount -= written;

          const pcm16 = floatToPcm16(chunk);
          const b64 = int16ToBase64(pcm16);
          if (b64) {
            this.sendJson({
              type: 'audio',
              audio: b64,
              sample_rate: TARGET_SAMPLE_RATE,
              format: 'pcm16',
            });
          }
        }
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);
      return true;
    } catch {
      onError?.('Microphone permission denied.');
      return false;
    }
  }

  stopLiveAudioStream(): void {
    this.pcmBuffer = [];
    this.pcmBufferedCount = 0;

    if (this.streamProcessor) {
      try {
        this.streamProcessor.onaudioprocess = null;
        this.streamProcessor.disconnect();
      } catch {
        // ignore
      }
      this.streamProcessor = null;
    }
    if (this.streamSource) {
      try {
        this.streamSource.disconnect();
      } catch {
        // ignore
      }
      this.streamSource = null;
    }
    if (this.streamZeroGain) {
      try {
        this.streamZeroGain.disconnect();
      } catch {
        // ignore
      }
      this.streamZeroGain = null;
    }
    if (this.streamMediaStream) {
      this.streamMediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.streamMediaStream = null;
    }
    if (this.streamAudioContext) {
      try {
        void this.streamAudioContext.close();
      } catch {
        // ignore
      }
      this.streamAudioContext = null;
    }
  }

  private ensurePlaybackContext(): AudioContext | null {
    if (this.playbackContext) {
      if (this.playbackContext.state === 'suspended') {
        void this.playbackContext.resume().catch(() => undefined);
      }
      return this.playbackContext;
    }
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      analyser.connect(ctx.destination);
      this.playbackContext = ctx;
      this.playbackAnalyser = analyser;
      return ctx;
    } catch {
      return null;
    }
  }

  private startPlaybackMeter(onLevel: (level: number) => void): void {
    this.stopPlaybackMeter();
    const analyser = this.playbackAnalyser;
    if (!analyser || typeof requestAnimationFrame !== 'function') return;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!this.isPlayingTts || !this.playbackAnalyser) return;
      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i += 1) {
        const norm = (data[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / data.length);
      onLevel(Math.min(1, rms * 4.5));
      this.playbackRafId = requestAnimationFrame(tick);
    };
    tick();
  }

  private stopPlaybackMeter(): void {
    if (this.playbackRafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.playbackRafId);
      }
      this.playbackRafId = null;
    }
  }

  private async enqueueTtsAudio(
    rawBuffer: ArrayBuffer,
    seq: number,
    callbacks: LiveBackendCallbacks
  ): Promise<void> {
    const ctx = this.ensurePlaybackContext();
    if (!ctx) return;

    const token = this.ttsPlaybackToken;
    this.ttsPendingDecode += 1;

    try {
      const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
      if (token !== this.ttsPlaybackToken || this.paused) {
        return;
      }
      this.ttsQueue.push({ seq, buffer: decoded });
      this.ttsQueue.sort((a, b) => a.seq - b.seq);
      this.pumpTtsQueue(callbacks);
    } catch {
      // Ignore malformed audio chunk
    } finally {
      if (token === this.ttsPlaybackToken) {
        this.ttsPendingDecode = Math.max(0, this.ttsPendingDecode - 1);
        this.maybeFinishTts(callbacks);
      }
    }
  }

  private pumpTtsQueue(callbacks: LiveBackendCallbacks): void {
    if (this.isPlayingTts || this.ttsQueue.length === 0 || this.paused) return;
    const ctx = this.ensurePlaybackContext();
    const analyser = this.playbackAnalyser;
    if (!ctx || !analyser) return;

    const next = this.ttsQueue.shift();
    if (!next) return;

    const source = ctx.createBufferSource();
    source.buffer = next.buffer;
    source.connect(analyser);

    const token = this.ttsPlaybackToken;
    this.currentTtsSource = source;
    this.isPlayingTts = true;
    this.startPlaybackMeter(callbacks.onLevel);

    source.onended = () => {
      if (token !== this.ttsPlaybackToken) return;
      this.currentTtsSource = null;
      this.isPlayingTts = false;
      this.stopPlaybackMeter();
      if (this.ttsQueue.length > 0 && !this.paused) {
        this.pumpTtsQueue(callbacks);
      } else {
        callbacks.onLevel(0);
        this.maybeFinishTts(callbacks);
      }
    };

    try {
      source.start(0);
    } catch {
      this.currentTtsSource = null;
      this.isPlayingTts = false;
      this.stopPlaybackMeter();
      callbacks.onLevel(0);
      this.maybeFinishTts(callbacks);
    }
  }

  private maybeFinishTts(callbacks: LiveBackendCallbacks): void {
    if (
      this.ttsStreamEnded &&
      this.ttsPendingDecode === 0 &&
      this.ttsQueue.length === 0 &&
      !this.isPlayingTts
    ) {
      this.ttsStreamEnded = false;
      callbacks.onLevel(0);
      callbacks.onTtsDone?.();
    }
  }

  stopTtsPlayback(onLevel?: (level: number) => void): void {
    this.ttsPlaybackToken += 1;
    this.ttsQueue = [];
    this.ttsPendingDecode = 0;
    this.ttsStreamEnded = false;
    this.isPlayingTts = false;
    this.stopPlaybackMeter();

    if (this.currentTtsSource) {
      const src = this.currentTtsSource;
      this.currentTtsSource = null;
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }

    onLevel?.(0);
  }

  private closePlaybackContext(): void {
    this.stopTtsPlayback();
    if (this.playbackAnalyser) {
      try {
        this.playbackAnalyser.disconnect();
      } catch {
        // ignore
      }
      this.playbackAnalyser = null;
    }
    if (this.playbackContext) {
      try {
        void this.playbackContext.close();
      } catch {
        // ignore
      }
      this.playbackContext = null;
    }
  }

  disconnectBackend(): void {
    this.liveGeneration += 1;
    this.liveReady = false;
    this.liveCallbacks = null;
    this.stopLiveAudioStream();
    this.closePlaybackContext();

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      } catch {
        // ignore
      }
    }
  }

  private stopMicMeter(): void {
    if (this.levelRafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.levelRafId);
      }
      this.levelRafId = null;
    }
    if (this.meterMediaStream) {
      this.meterMediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.meterMediaStream = null;
    }
    if (this.meterAudioContext) {
      try {
        void this.meterAudioContext.close();
      } catch {
        // ignore
      }
      this.meterAudioContext = null;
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
      const base =
        0.25 + 0.5 * Math.abs(Math.sin(tick)) + 0.25 * Math.abs(Math.cos(tick * 2.1));
      onLevel(Math.min(1, base * amplitude));
    }, 65);
  }

  private async startWebMicMeter(rec: SpeechRecognitionLike, onLevel: (level: number) => void): Promise<void> {
    if (
      Platform.OS !== 'web' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      onLevel(0);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (this.recognition !== rec || !this.active || this.muted || this.paused) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.meterMediaStream = stream;
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) {
        this.stopMicMeter();
        return;
      }

      const ctx = new AudioCtx();
      this.meterAudioContext = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const sample = () => {
        if (!this.active || !this.meterAudioContext || this.muted || this.paused) return;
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
      if (this.recognition === rec) this.stopMicMeter();
    }
  }

  /** Local fallback Speech Recognition listening (respects muted & paused flags). */
  startListening(callbacks: ListeningCallbacks): boolean {
    this.interrupt(callbacks.onLevel);
    if (this.muted || this.paused) {
      callbacks.onLevel(0);
      return false;
    }
    this.active = true;

    const SpeechCtor = getSpeechCtor();
    if (!SpeechCtor) {
      callbacks.onError(
        Platform.OS === 'web'
          ? 'Browser voice capture unavailable.'
          : 'Speech recognition is unavailable in this build.'
      );
      callbacks.onLevel(0);
      return false;
    }

    callbacks.onError(null);

    try {
      const rec = new SpeechCtor();
      rec.lang = callbacks.language;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let committed = false;

      rec.onresult = (event) => {
        if (!this.active || this.muted || this.paused) return;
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
        this.stopListeningOnly();
        callbacks.onLevel(0);
        if (event.error === 'no-speech' || event.error === 'aborted') {
          callbacks.onError('No speech heard. Try again when ready.');
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          callbacks.onError('Microphone permission denied.');
        } else if (event.error === 'network') {
          callbacks.onError('Could not connect to the browser speech service.');
        } else {
          callbacks.onError(`Mic issue (${event.error}). Please try again.`);
        }
      };

      rec.onend = () => {
        if (this.recognition === rec) {
          this.recognition = null;
          this.stopMicMeter();
          callbacks.onLevel(0);
          if (!committed) callbacks.onError('Speech recognition stopped. Try again when ready.');
        }
      };

      this.recognition = rec;
      rec.start();
      void this.startWebMicMeter(rec, callbacks.onLevel);
      return true;
    } catch {
      this.stopListeningOnly();
      callbacks.onError('Could not start microphone.');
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

  /** Local fallback Speech Synthesis playback with cadence level callbacks. */
  async speak(
    text: string,
    language: string,
    onLevel: (level: number) => void
  ): Promise<void> {
    this.interrupt(onLevel);
    if (this.paused) {
      onLevel(0);
      return;
    }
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

    const synth = (window as unknown as GlobalWithAudio).speechSynthesis;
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
    this.stopTtsPlayback(onLevel);

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const synth = (window as unknown as GlobalWithAudio).speechSynthesis;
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

  /** Cleanly tears down all audio contexts, streams, TTS buffers, Web Speech, and WS. */
  shutdown(onLevel?: (level: number) => void): void {
    this.muted = false;
    this.paused = false;
    this.interrupt(onLevel);
    this.disconnectBackend();
  }
}

export const voiceEngine = new VoiceEngine();
