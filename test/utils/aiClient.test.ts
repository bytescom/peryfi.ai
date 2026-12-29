import {
  getFastApiBaseUrl,
  setFastApiBaseUrl,
  isAiBackendAvailable,
  sendChatMessage,
  proposeAgentAction,
  executeAgentAction,
  fetchAvailableModels,
  DEFAULT_CHAT_MODEL,
  DEFAULT_VOICE_MODEL,
  SARVAM_TOKEN_FACTORY_MODELS,
  AiClientError,
} from '../../src/lib/aiClient';
import * as supabaseModule from '../../src/lib/supabase';

// Mock getAuthSession
jest.mock('../../src/lib/supabase', () => ({
  getAuthSession: jest.fn(),
}));

describe('aiClient', () => {
  const originalEnv = process.env;
  const mockFetch = jest.fn();

  beforeEach(() => {
    setFastApiBaseUrl(null);
    process.env = { ...originalEnv };
    global.fetch = mockFetch as unknown as typeof fetch;
    mockFetch.mockReset();
    (supabaseModule.getAuthSession as jest.Mock).mockReset();
  });

  afterAll(() => {
    setFastApiBaseUrl(null);
    process.env = originalEnv;
  });

  describe('configuration helpers', () => {
    it('returns default localhost URL when not configured', () => {
      setFastApiBaseUrl(null);
      expect(getFastApiBaseUrl()).toBe('http://localhost:8000');
    });

    it('returns configured URL without trailing slashes', () => {
      setFastApiBaseUrl('https://api.peryfi.internal///');
      expect(getFastApiBaseUrl()).toBe('https://api.peryfi.internal');
      expect(isAiBackendAvailable()).toBe(true);
    });
  });

  describe('authenticated requests', () => {
    it('throws AiClientError if user is not authenticated', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue(null);

      await expect(
        sendChatMessage({ messages: [{ sender: 'user', content: 'hello' }] })
      ).rejects.toThrow(AiClientError);

      await expect(
        sendChatMessage({ messages: [{ sender: 'user', content: 'hello' }] })
      ).rejects.toThrow('Authentication required: user is not logged in');
    });

    it('sends chat completion request with Bearer authorization header', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        access_token: 'fake-jwt-token-xyz',
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            conversation_id: 'conv-123',
            message: { sender: 'assistant', content: 'Hello! Ledger active.' },
            citations: [],
            suggested_followups: ['Check budget'],
          },
        }),
      });

      const response = await sendChatMessage({
        messages: [{ sender: 'user', content: 'How much did I save?' }],
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8000/api/v1/chat',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer fake-jwt-token-xyz',
            'Content-Type': 'application/json',
          }),
        })
      );
      expect(response.conversation_id).toBe('conv-123');
      expect(response.message.content).toBe('Hello! Ledger active.');
    });

    it('handles agent action proposal (Phase 1)', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        access_token: 'fake-jwt-token-xyz',
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            proposal_id: 'prop-1',
            action_type: 'create_transaction',
            summary: 'Add 500 coffee',
            parameters: { amount_paise: 50000 },
            requires_confirmation: true,
            idempotency_key: 'idem-1',
          },
        }),
      });

      const proposal = await proposeAgentAction('Add 500 coffee');
      expect(proposal.proposal_id).toBe('prop-1');
      expect(proposal.idempotency_key).toBe('idem-1');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/agents/propose?intent=Add+500+coffee'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('handles agent action execution (Phase 2)', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        access_token: 'fake-jwt-token-xyz',
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            action_id: 'act-1',
            action_type: 'create_transaction',
            status: 'confirmed',
            message: 'Transaction recorded',
            idempotency_key: 'idem-1',
          },
        }),
      });

      const result = await executeAgentAction({
        proposal_id: 'prop-1',
        idempotency_key: 'idem-1',
        approved: true,
      });

      expect(result.status).toBe('confirmed');
      expect(result.idempotency_key).toBe('idem-1');
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8000/api/v1/agents/execute',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            proposal_id: 'prop-1',
            idempotency_key: 'idem-1',
            approved: true,
          }),
        })
      );
    });

    it('handles backend HTTP error details properly', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        access_token: 'fake-jwt-token-xyz',
      });

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          detail: 'Invalid action parameters',
        }),
      });

      await expect(
        executeAgentAction({
          proposal_id: 'prop-1',
          idempotency_key: 'idem-1',
          approved: true,
        })
      ).rejects.toThrow('Invalid action parameters');
    });

    it('forwards model field in sendChatMessage payload', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        access_token: 'fake-jwt-token-xyz',
      });

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            conversation_id: 'conv-456',
            message: { sender: 'assistant', content: 'Switched model.' },
            citations: [],
            suggested_followups: [],
            model_used: 'qwen38-27b',
          },
        }),
      });

      const response = await sendChatMessage({
        messages: [{ sender: 'user', content: 'Analyze my spending' }],
        model: 'qwen38-27b',
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8000/api/v1/chat',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            messages: [{ sender: 'user', content: 'Analyze my spending' }],
            model: 'qwen38-27b',
          }),
        })
      );
      expect(response.model_used).toBe('qwen38-27b');
    });
  });

  describe('Sarvam Token Factory model catalog', () => {
    it('exports all 10 exact model IDs and matching defaults', () => {
      const expectedIds = [
        'sarvam-105b-conversations',
        'sarvam-105b',
        'deepseekv4.1-flash-1017-interactive',
        'deepseekv4.1-flash-1017',
        'deepseekv4.1-flash-1214',
        'glm5.3',
        'glm5.3-flash',
        'gemma4',
        'qwen38-27b',
        'kimi-k3.1-pro',
      ];

      expect(SARVAM_TOKEN_FACTORY_MODELS).toHaveLength(10);
      expect(SARVAM_TOKEN_FACTORY_MODELS.map((m) => m.id)).toEqual(expectedIds);
      expect(DEFAULT_CHAT_MODEL).toBe('sarvam-105b');
      expect(DEFAULT_VOICE_MODEL).toBe('sarvam-105b-conversations');
      expect(SARVAM_TOKEN_FACTORY_MODELS.every((m) => m.voiceReady)).toBe(true);
    });

    it('fetchAvailableModels maps snake_case backend JSON cleanly', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            sarvam_configured: true,
            base_url: 'https://api.sarvam.ai/v2',
            default_chat_model: 'sarvam-105b',
            default_voice_model: 'sarvam-105b-conversations',
            stt_model: 'saaras:v4',
            tts_model: 'bulbul:v4-flash',
            tts_speaker: 'shubh_enhi_ads',
            models: [
              {
                id: 'gemma4',
                label: 'Gemma 4 31B',
                provider: 'Google',
                category: 'vision',
                context_window: 262144,
                supports_tools: true,
                voice_ready: true,
                description: 'Long-context multimodal model',
              },
            ],
          },
        }),
      });

      const result = await fetchAvailableModels();

      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:8000/api/v1/models',
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.sarvamConfigured).toBe(true);
      expect(result.baseUrl).toBe('https://api.sarvam.ai/v2');
      expect(result.defaultChatModel).toBe('sarvam-105b');
      expect(result.defaultVoiceModel).toBe('sarvam-105b-conversations');
      expect(result.sttModel).toBe('saaras:v4');
      expect(result.ttsModel).toBe('bulbul:v4-flash');
      expect(result.ttsSpeaker).toBe('shubh_enhi_ads');
      expect(result.models).toEqual([
        {
          id: 'gemma4',
          label: 'Gemma 4 31B',
          provider: 'Google',
          category: 'vision',
          contextWindow: 262144,
          supportsTools: true,
          voiceReady: true,
          description: 'Long-context multimodal model',
        },
      ]);
    });

    it('fetchAvailableModels falls back cleanly on network failure', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network unreachable'));

      const result = await fetchAvailableModels();

      expect(result).toEqual({
        sarvamConfigured: false,
        models: SARVAM_TOKEN_FACTORY_MODELS,
        defaultChatModel: DEFAULT_CHAT_MODEL,
        defaultVoiceModel: DEFAULT_VOICE_MODEL,
        sttModel: 'saaras:v4',
        ttsModel: 'bulbul:v4-flash',
        ttsSpeaker: 'shubh_enhi_ads',
      });
    });

    it('fetchAvailableModels falls back cleanly on non-OK HTTP response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 503,
      });

      const result = await fetchAvailableModels();

      expect(result.sarvamConfigured).toBe(false);
      expect(result.models).toHaveLength(10);
      expect(result.defaultChatModel).toBe(DEFAULT_CHAT_MODEL);
      expect(result.defaultVoiceModel).toBe(DEFAULT_VOICE_MODEL);
    });
  });
});
