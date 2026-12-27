import {
  getFastApiBaseUrl,
  setFastApiBaseUrl,
  isAiBackendAvailable,
  sendChatMessage,
  proposeAgentAction,
  executeAgentAction,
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
  });
});
