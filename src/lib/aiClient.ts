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
}

export interface ChatCompletionResponse {
  conversation_id: string;
  message: ChatMessage;
  citations: ChatMessageCitation[];
  suggested_followups: string[];
}

export type AgentActionType =
  | 'create_transaction'
  | 'update_transaction'
  | 'delete_transaction'
  | 'adjust_budget'
  | 'adjust_goal';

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
