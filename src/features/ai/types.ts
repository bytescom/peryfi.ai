export type AssistantMode = 'assistant' | 'spending' | 'budget' | 'savings';

export type AssistantSuggestionIcon =
  | 'pie-chart'
  | 'help-circle'
  | 'search'
  | 'sparkles'
  | 'wallet'
  | 'target';

export interface AssistantSuggestion {
  label: string;
  prompt: string;
  icon: AssistantSuggestionIcon;
}

export interface AssistantModeMeta {
  id: AssistantMode;
  label: string;
  subtitle: string;
  suggestions: AssistantSuggestion[];
}

export interface AICardRow {
  id: string;
  label: string;
  value: string;
  meta?: string;
  iconName?: string | null;
  color?: string | null;
  /** Progress ratio between 0 and 1 for slim progress bars (e.g. budgets, goals). */
  progress?: number;
  tone?: 'normal' | 'warning' | 'danger' | 'positive';
}

export interface AICardAction {
  label: string;
  route: string;
}

export interface AIRichCard {
  eyebrow?: string;
  metricLabel?: string;
  metricValue?: string;
  rows?: AICardRow[];
  insight: string;
  action?: AICardAction;
}

export interface AIChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  card?: AIRichCard;
  followUps?: string[];
  timestamp: string;
}

export interface AIConversationThread {
  id: string;
  title: string;
  mode: AssistantMode;
  updatedAt: string;
  messages: AIChatMessage[];
}
