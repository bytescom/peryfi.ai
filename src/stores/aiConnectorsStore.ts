import { create } from 'zustand';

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


const DEFAULT_CONNECTED: Record<AIConnectorId, boolean> = {
  gmail: false,
  google_calendar: false,
  google_drive: false,
  sms_upi: false,
  bank_statement: false,
  whatsapp_receipts: false,
};

// Preview cards never imply provider authorization, including legacy browser flags.
export const useAiConnectorsStore = create(() => ({ connected: DEFAULT_CONNECTED }));
