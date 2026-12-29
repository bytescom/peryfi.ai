import { Platform } from 'react-native';
import { create } from 'zustand';
import { haptics } from '@/utils/haptics';

export type AIConnectorId =
  | 'gmail'
  | 'google_calendar'
  | 'google_drive'
  | 'sms_upi'
  | 'bank_statement'
  | 'whatsapp_receipts';

export interface AIConnectorMeta {
  id: AIConnectorId;
  name: string;
  description: string;
  actionPrompt: string;
  badge: string;
}

export const AI_CONNECTORS: AIConnectorMeta[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    description: 'Auto-read receipts, bills & bank alerts',
    actionPrompt: 'Scan my Gmail receipts',
    badge: 'Popular',
  },
  {
    id: 'google_calendar',
    name: 'Google Calendar',
    description: 'Sync bill due dates & EMI reminders',
    actionPrompt: 'Sync upcoming bills to Google Calendar',
    badge: 'Sync',
  },
  {
    id: 'google_drive',
    name: 'Google Drive',
    description: 'Encrypted backups & receipt vault',
    actionPrompt: 'Open Backup',
    badge: 'Backup',
  },
  {
    id: 'sms_upi',
    name: 'SMS & UPI Alerts',
    description: 'Detect UPI, card & bank debits',
    actionPrompt: 'Analyze my spending',
    badge: 'Auto',
  },
  {
    id: 'bank_statement',
    name: 'Bank Statement',
    description: 'Import PDF/CSV statements',
    actionPrompt: 'Open Backup',
    badge: 'Import',
  },
  {
    id: 'whatsapp_receipts',
    name: 'WhatsApp Receipts',
    description: 'Parse forwarded bills & splits',
    actionPrompt: 'Add ₹250 coffee expense',
    badge: 'Quick',
  },
];

const STORAGE_KEY = 'peryfi_ai_connectors_v1';

const DEFAULT_CONNECTED: Record<AIConnectorId, boolean> = {
  gmail: false,
  google_calendar: false,
  google_drive: false,
  sms_upi: false,
  bank_statement: false,
  whatsapp_receipts: false,
};

function readInitialConnected(): Record<AIConnectorId, boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { ...DEFAULT_CONNECTED };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONNECTED };
    const parsed = JSON.parse(raw) as Partial<Record<AIConnectorId, boolean>>;
    return {
      gmail: Boolean(parsed.gmail),
      google_calendar: Boolean(parsed.google_calendar),
      google_drive: Boolean(parsed.google_drive),
      sms_upi: Boolean(parsed.sms_upi),
      bank_statement: Boolean(parsed.bank_statement),
      whatsapp_receipts: Boolean(parsed.whatsapp_receipts),
    };
  } catch {
    return { ...DEFAULT_CONNECTED };
  }
}

function persistConnected(state: Record<AIConnectorId, boolean>): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

interface AiConnectorsState {
  connected: Record<AIConnectorId, boolean>;
  toggleConnector: (id: AIConnectorId) => void;
  setConnector: (id: AIConnectorId, value: boolean) => void;
}

export const useAiConnectorsStore = create<AiConnectorsState>((set) => ({
  connected: readInitialConnected(),

  toggleConnector: (id) => {
    set((state) => {
      const nextValue = !state.connected[id];
      const next = { ...state.connected, [id]: nextValue };
      persistConnected(next);
      if (nextValue) {
        haptics.success();
      } else {
        haptics.tap();
      }
      return { connected: next };
    });
  },

  setConnector: (id, value) => {
    set((state) => {
      const next = { ...state.connected, [id]: value };
      persistConnected(next);
      return { connected: next };
    });
  },
}));
