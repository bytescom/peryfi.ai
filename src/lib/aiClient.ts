/**
 * AI Service Client
 * 
 * Provides typed, decoupled API boundaries for communicating with the
 * FastAPI backend (AI chat and agentic workflows).
 * 
 * In Version 1, this client acts as a dormant/optional boundary so that the
 * core finance app functions completely offline and without AI dependencies.
 */

import { getAuthSession } from './supabase';

export interface ChatMessageCitation {
  source_table: string;
  record_id: string;
  snippet?: string;
  metadata?: Record<string, unknown>;
}

export interface ChatMessage {
  id?: string;
  sender: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
  citations?: ChatMessageCitation[];
}

export interface FinanceContextSnapshot {
  currency: string;
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  safeToSpend: number;
  accounts: { name: string; type: string; balance?: number }[];
  categories: { name: string; type: string }[];
  recentTransactions: {
    id?: string;
    title: string;
    amount: number;
    type: string;
    category: string;
    date?: string;
  }[];
  budgets?: { category: string; spent: number; limit: number; remaining: number }[];
  goals?: { name: string; saved: number; target: number; targetDate: string }[];
  loans?: { name: string; direction: 'owed' | 'owe'; amount: number; settled: boolean }[];
  subscriptions?: {
    name: string;
    amount: number;
    interval: string;
    nextDue: string;
    kind: string;
    active: boolean;
  }[];
  connectors?: { id: string; name: string; connected: boolean }[];
}

export type SarvamModelCategory = 'voice' | 'reasoning' | 'fast' | 'agent' | 'vision';

export interface SarvamModelInfo {
  id: string;
  label: string;
  provider: string;
  category: SarvamModelCategory;
  contextWindow: number;
  supportsTools: boolean;
  voiceReady: boolean;
  description: string;
}

export const DEFAULT_CHAT_MODEL = 'sarvam-105b';
export const DEFAULT_VOICE_MODEL = 'sarvam-105b-conversations';

export const SARVAM_TOKEN_FACTORY_MODELS: SarvamModelInfo[] = [
  {
    id: 'sarvam-105b-conversations',
    label: 'Sarvam 105B Live',
    provider: 'Sarvam',
    category: 'voice',
    contextWindow: 32768,
    supportsTools: true,
    voiceReady: true,
    description: 'Low-latency conversational model tuned for live multilingual voice turns.',
  },
  {
    id: 'sarvam-105b',
    label: 'Sarvam 105B',
    provider: 'Sarvam',
    category: 'reasoning',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Flagship Sarvam reasoning model for financial analysis and planning.',
  },
  {
    id: 'deepseekv4.1-flash-1017-interactive',
    label: 'DeepSeek v4.1 Interactive',
    provider: 'DeepSeek',
    category: 'fast',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Interactive fast-response DeepSeek model for responsive dialogue.',
  },
  {
    id: 'deepseekv4.1-flash-1017',
    label: 'DeepSeek v4.1 Flash',
    provider: 'DeepSeek',
    category: 'fast',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'High-throughput flash model for quick queries and summaries.',
  },
  {
    id: 'deepseekv4.1-flash-1214',
    label: 'DeepSeek v4.1 Flash (1214)',
    provider: 'DeepSeek',
    category: 'fast',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Updated DeepSeek flash checkpoint with refined tool calling.',
  },
  {
    id: 'glm5.3',
    label: 'GLM 5.3',
    provider: 'Zhipu GLM',
    category: 'agent',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Agentic GLM model strong at multi-step tool orchestration.',
  },
  {
    id: 'glm5.3-flash',
    label: 'GLM 5.3 Flash',
    provider: 'Zhipu GLM',
    category: 'fast',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Lightweight GLM flash model built for fast tool-assisted replies.',
  },
  {
    id: 'gemma4',
    label: 'Gemma 4 31B',
    provider: 'Google',
    category: 'vision',
    contextWindow: 262144,
    supportsTools: true,
    voiceReady: true,
    description: 'Long-context multimodal Gemma 4 model with 256K window.',
  },
  {
    id: 'qwen38-27b',
    label: 'Qwen 3.8 27B',
    provider: 'Qwen',
    category: 'reasoning',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Dense reasoning model suited for structured finance math.',
  },
  {
    id: 'kimi-k3.1-pro',
    label: 'Kimi K3.1 Pro',
    provider: 'Moonshot',
    category: 'reasoning',
    contextWindow: 131072,
    supportsTools: true,
    voiceReady: true,
    description: 'Deep reasoning model for complex budgeting and cashflow analysis.',
  },
];

export interface AvailableModelsResponse {
  sarvamConfigured: boolean;
  baseUrl?: string;
  models: SarvamModelInfo[];
  defaultChatModel: string;
  defaultVoiceModel: string;
  sttModel: string;
  ttsModel: string;
  ttsSpeaker: string;
}

const VALID_MODEL_CATEGORIES = new Set<SarvamModelCategory>([
  'voice',
  'reasoning',
  'fast',
  'agent',
  'vision',
]);

interface RawSarvamModelInfo {
  id?: unknown;
  label?: unknown;
  provider?: unknown;
  category?: unknown;
  context_window?: unknown;
  contextWindow?: unknown;
  supports_tools?: unknown;
  supportsTools?: unknown;
  voice_ready?: unknown;
  voiceReady?: unknown;
  description?: unknown;
}

interface RawAvailableModelsData {
  sarvam_configured?: unknown;
  base_url?: unknown;
  default_chat_model?: unknown;
  default_voice_model?: unknown;
  stt_model?: unknown;
  tts_model?: unknown;
  tts_speaker?: unknown;
  models?: unknown;
}

function getFallbackAvailableModels(): AvailableModelsResponse {
  return {
    sarvamConfigured: false,
    models: SARVAM_TOKEN_FACTORY_MODELS,
    defaultChatModel: DEFAULT_CHAT_MODEL,
    defaultVoiceModel: DEFAULT_VOICE_MODEL,
    sttModel: 'saaras:v4',
    ttsModel: 'bulbul:v4-flash',
    ttsSpeaker: 'shubh_enhi_ads',
  };
}

function mapRawModelInfo(raw: RawSarvamModelInfo): SarvamModelInfo | null {
  if (typeof raw?.id !== 'string' || !raw.id.trim()) return null;
  const rawCategory = typeof raw.category === 'string' ? raw.category : '';
  const category: SarvamModelCategory = VALID_MODEL_CATEGORIES.has(
    rawCategory as SarvamModelCategory
  )
    ? (rawCategory as SarvamModelCategory)
    : 'reasoning';
  const contextWindow =
    typeof raw.context_window === 'number'
      ? raw.context_window
      : typeof raw.contextWindow === 'number'
        ? raw.contextWindow
        : 131072;
  const supportsTools =
    typeof raw.supports_tools === 'boolean'
      ? raw.supports_tools
      : typeof raw.supportsTools === 'boolean'
        ? raw.supportsTools
        : true;
  const voiceReady =
    typeof raw.voice_ready === 'boolean'
      ? raw.voice_ready
      : typeof raw.voiceReady === 'boolean'
        ? raw.voiceReady
        : true;

  return {
    id: raw.id,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : raw.id,
    provider: typeof raw.provider === 'string' && raw.provider.trim() ? raw.provider : 'Sarvam',
    category,
    contextWindow,
    supportsTools,
    voiceReady,
    description: typeof raw.description === 'string' ? raw.description : '',
  };
}

export interface ChatCompletionRequest {
  messages: ChatMessage[];
  conversation_id?: string;
  context_filter?: {
    account_ids?: string[];
    date_range?: {
      start_date: string;
      end_date: string;
    };
  };
  finance_context?: FinanceContextSnapshot;
  language?: string;
  model?: string;
}

export interface ChatCompletionResponse {
  conversation_id: string;
  message: ChatMessage;
  citations: ChatMessageCitation[];
  suggested_followups: string[];
  model_used?: string;
}

export type AgentActionType =
  | 'create_transaction'
  | 'update_transaction'
  | 'delete_transaction'
  | 'adjust_budget'
  | 'adjust_goal'
  | 'create_loan'
  | 'create_subscription';

export interface AgentActionProposal {
  proposal_id: string;
  action_type: AgentActionType;
  summary: string;
  parameters: Record<string, unknown>;
  estimated_impact?: Record<string, unknown>;
  requires_confirmation: boolean;
  idempotency_key: string;
}

export interface ActionConfirmRequest {
  proposal_id: string;
  idempotency_key: string;
  approved: boolean;
  override_parameters?: Record<string, unknown>;
}

export interface ActionResult {
  action_id: string;
  action_type: string;
  status: 'confirmed' | 'rejected' | 'failed';
  message: string;
  affected_table?: string;
  affected_record_id?: string;
  idempotency_key: string;
}

export interface ApiResponseEnvelope<T> {
  success: boolean;
  data: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class AiClientError extends Error {
  public status?: number;
  public code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'AiClientError';
    this.status = status;
    this.code = code;
  }
}

let customBaseUrl: string | null = null;

/** Allows overriding the FastAPI base URL dynamically (e.g. in tests or settings). */
export function setFastApiBaseUrl(url: string | null): void {
  customBaseUrl = url;
}

/** Returns the configured FastAPI service URL, defaulting to local dev port 8000. */
export function getFastApiBaseUrl(): string {
  if (customBaseUrl) {
    return customBaseUrl.replace(/\/+$/, '');
  }
  const url = process.env.EXPO_PUBLIC_FASTAPI_URL?.trim();
  if (url) return url.replace(/\/+$/, '');
  return 'http://localhost:8000';
}

/** Check if the AI backend service is explicitly enabled via environment variable or override. */
export function isAiBackendAvailable(): boolean {
  if (customBaseUrl) return true;
  return Boolean(process.env.EXPO_PUBLIC_FASTAPI_URL?.trim());
}

/** Helper to retrieve the current user's Supabase JWT for backend authentication. */
async function getBearerToken(): Promise<string> {
  const session = await getAuthSession();
  const token = session?.access_token;
  if (!token) {
    throw new AiClientError('Authentication required: user is not logged in', 401, 'UNAUTHENTICATED');
  }
  return token;
}

/** Internal generic request helper with auth header injection. */
async function requestWithAuth<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = getFastApiBaseUrl();
  const token = await getBearerToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string> | undefined),
  };

  const response = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorDetail = `AI backend error: HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.detail) {
        errorDetail = typeof errJson.detail === 'string' ? errJson.detail : JSON.stringify(errJson.detail);
      }
    } catch {
      // ignore json parse error on non-json error responses
    }
    throw new AiClientError(errorDetail, response.status);
  }

  const envelope: ApiResponseEnvelope<T> = await response.json();
  if (!envelope.success) {
    throw new AiClientError(
      envelope.error?.message || 'Operation failed on AI backend',
      response.status,
      envelope.error?.code
    );
  }

  return envelope.data;
}

/**
 * Fetches available Sarvam Token Factory models from the FastAPI backend (public endpoint).
 * Falls back cleanly to the local catalog when offline, unreachable, or timed out.
 */
export async function fetchAvailableModels(): Promise<AvailableModelsResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(`${getFastApiBaseUrl()}/api/v1/models`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return getFallbackAvailableModels();
    }

    const envelope = (await response.json()) as ApiResponseEnvelope<RawAvailableModelsData>;
    if (!envelope?.success || !envelope.data || typeof envelope.data !== 'object') {
      return getFallbackAvailableModels();
    }

    const data = envelope.data;
    const rawModels = Array.isArray(data.models) ? data.models : [];
    const mappedModels = rawModels
      .map((item) => mapRawModelInfo(item as RawSarvamModelInfo))
      .filter((item): item is SarvamModelInfo => item !== null);

    return {
      sarvamConfigured: Boolean(data.sarvam_configured),
      baseUrl: typeof data.base_url === 'string' ? data.base_url : undefined,
      models: mappedModels.length > 0 ? mappedModels : SARVAM_TOKEN_FACTORY_MODELS,
      defaultChatModel:
        typeof data.default_chat_model === 'string' && data.default_chat_model.trim()
          ? data.default_chat_model
          : DEFAULT_CHAT_MODEL,
      defaultVoiceModel:
        typeof data.default_voice_model === 'string' && data.default_voice_model.trim()
          ? data.default_voice_model
          : DEFAULT_VOICE_MODEL,
      sttModel:
        typeof data.stt_model === 'string' && data.stt_model.trim()
          ? data.stt_model
          : 'saaras:v4',
      ttsModel:
        typeof data.tts_model === 'string' && data.tts_model.trim()
          ? data.tts_model
          : 'bulbul:v4-flash',
      ttsSpeaker:
        typeof data.tts_speaker === 'string' && data.tts_speaker.trim()
          ? data.tts_speaker
          : 'shubh_enhi_ads',
    };
  } catch {
    return getFallbackAvailableModels();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sends a conversation history payload to the FastAPI chat completion endpoint.
 */
export async function sendChatMessage(
  request: ChatCompletionRequest
): Promise<ChatCompletionResponse> {
  return requestWithAuth<ChatCompletionResponse>('/api/v1/chat', {
    method: 'POST',
    body: JSON.stringify(request),
  });
}

/**
 * Phase 1: Submits natural language intent to propose a structured financial action.
 */
export async function proposeAgentAction(
  intent: string
): Promise<AgentActionProposal> {
  const query = new URLSearchParams({ intent }).toString();
  return requestWithAuth<AgentActionProposal>(`/api/v1/agents/propose?${query}`, {
    method: 'POST',
  });
}

/**
 * Phase 2: Confirms and executes an agent-proposed action with an idempotency key.
 */
export async function executeAgentAction(
  confirmation: ActionConfirmRequest
): Promise<ActionResult> {
  return requestWithAuth<ActionResult>('/api/v1/agents/execute', {
    method: 'POST',
    body: JSON.stringify(confirmation),
  });
}
