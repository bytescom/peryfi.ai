import { getBudgetRows, setBudgetLimit } from '@/db/queries/budgets';
import { createGoal, getGoals } from '@/db/queries/goals';
import { createLoan, getLoans } from '@/db/queries/loans';
import { createRecurringRule, listRecurringRules } from '@/db/queries/recurringRules';
import type { EnrichedTransaction } from '@/db/queries/transactions';
import type { Account, Category } from '@/db/types';
import type { FinanceContextSnapshot } from '@/lib/aiClient';
import {
  AI_CONNECTORS,
  useAiConnectorsStore,
  type AIConnectorId,
} from '@/stores/aiConnectorsStore';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { localDateISO, localMonthKey } from '@/utils/dates';
import { formatCurrency } from '@/utils/formatters';
import { generateUUID } from '@/utils/uuid';
import type { AIChatMessage, AIRichCard, AssistantMode } from '../types';
import { generateAssistantReply } from '../utils/localAssistant';

export interface VoiceLanguageOption {
  code: string;
  shortLabel: string;
  label: string;
  greeting: string;
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguageOption[] = [
  { code: 'auto', shortLabel: 'Auto', label: 'Auto Detect', greeting: 'Hello, how are you?' },
  { code: 'en-IN', shortLabel: 'EN', label: 'English (IN)', greeting: 'Hello, how are you?' },
  { code: 'hi-IN', shortLabel: 'हिंदी', label: 'हिंदी', greeting: 'नमस्ते, आप कैसे हैं?' },
  { code: 'mr-IN', shortLabel: 'मराठी', label: 'मराठी', greeting: 'नमस्कार, तुम्ही कसे आहात?' },
  { code: 'ta-IN', shortLabel: 'தமிழ்', label: 'தமிழ்', greeting: 'வணக்கம், நீங்கள் எப்படி இருக்கிறீர்கள்?' },
  { code: 'te-IN', shortLabel: 'తెలుగు', label: 'తెలుగు', greeting: 'నమస్కారం, మీరు ఎలా ఉన్నారు?' },
  { code: 'bn-IN', shortLabel: 'বাংলা', label: 'বাংলা', greeting: 'নমস্কার, আপনি কেমন আছেন?' },
  { code: 'gu-IN', shortLabel: 'ગુજરાતી', label: 'ગુજરાતી', greeting: 'નમસ્તે, તમે કેમ છો?' },
  { code: 'kn-IN', shortLabel: 'ಕನ್ನಡ', label: 'ಕನ್ನಡ', greeting: 'ನಮಸ್ಕಾರ, ನೀವು ಹೇಗಿದ್ದೀರಿ?' },
  { code: 'ml-IN', shortLabel: 'മലയാളം', label: 'മലയാളം', greeting: 'നമസ്കാരം, സുഖമാണോ?' },
  { code: 'pa-IN', shortLabel: 'ਪੰਜਾਬੀ', label: 'ਪੰਜਾਬੀ', greeting: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?' },
  { code: 'en-US', shortLabel: 'EN-US', label: 'English (US)', greeting: 'Hello, how are you?' },
];

export function getGreetingForLanguage(langCode: string): string {
  const exact = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === langCode);
  if (exact) return exact.greeting;
  const prefix = langCode.split('-')[0]?.toLowerCase();
  const byPrefix = SUPPORTED_VOICE_LANGUAGES.find((l) =>
    l.code.toLowerCase().startsWith(prefix ?? '')
  );
  return byPrefix?.greeting ?? 'Hello, how are you?';
}

export function getLanguageOption(langCode: string): VoiceLanguageOption {
  return (
    SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === langCode) ??
    SUPPORTED_VOICE_LANGUAGES[0]
  );
}

export interface AgentNavigationTarget {
  route: string;
  screenName: string;
  spokenNarration: string;
}

export type MoneyMutationKind =
  | 'add_transaction'
  | 'edit_transaction'
  | 'delete_transaction'
  | 'create_goal'
  | 'set_budget'
  | 'create_loan'
  | 'create_subscription';

export interface AgentMoneyProposal {
  id: string;
  kind: MoneyMutationKind;
  title: string;
  summary: string;
  details: { label: string; value: string }[];
  spokenConfirmation: string;
  destructive?: boolean;
  targetRoute?: string;
  payload: Record<string, unknown>;
}

export interface AgentConnectorAction {
  connectorId: AIConnectorId;
  name: string;
  connected: boolean;
}

export interface AgentTurnResult {
  replyText: string;
  statusNote?: string;
  navigation?: AgentNavigationTarget;
  proposal?: AgentMoneyProposal;
  connectorAction?: AgentConnectorAction;
  card?: AIRichCard;
  followUps?: string[];
}

export interface AgentExecutionResult {
  ok: boolean;
  spokenResult: string;
  statusNote: string;
  navigateTo?: string;
}

interface RouteDef {
  route: string;
  screenName: string;
  keywords: string[];
}

const ROUTE_TABLE: RouteDef[] = [
  { route: '/goals', screenName: 'Goals', keywords: ['goals', 'goal', 'savings goal', 'lakshya'] },
  { route: '/loans', screenName: 'Loans', keywords: ['loans', 'loan', 'udhaar', 'debt', 'debts', 'lent', 'borrowed'] },
  { route: '/subscriptions', screenName: 'Subscriptions', keywords: ['subscriptions', 'subscription', 'recurring bills', 'subs'] },
  { route: '/scheduled', screenName: 'Scheduled', keywords: ['scheduled', 'recurring', 'autopay', 'bills'] },
  { route: '/accounts', screenName: 'Accounts', keywords: ['accounts', 'account', 'wallets', 'wallet', 'banks', 'bank'] },
  { route: '/categories', screenName: 'Categories', keywords: ['categories', 'category'] },
  { route: '/calendar', screenName: 'Calendar', keywords: ['calendar', 'calender'] },
  { route: '/insights', screenName: 'Insights', keywords: ['insights', 'insight', 'report', 'reports'] },
  { route: '/(tabs)/analytics?tab=budget', screenName: 'Budget', keywords: ['budget', 'budgets', 'limits'] },
  { route: '/(tabs)/analytics?tab=transactions', screenName: 'Transactions', keywords: ['transactions', 'transaction', 'history', 'all spending', 'expenses'] },
  { route: '/(tabs)/analytics?tab=categories', screenName: 'Analytics', keywords: ['analytics', 'spending chart', 'breakdown'] },
  { route: '/settings/backup', screenName: 'Backup', keywords: ['backup', 'export'] },
  { route: '/settings/sync', screenName: 'Sync', keywords: ['sync', 'cloud sync'] },
  { route: '/settings', screenName: 'Settings', keywords: ['settings', 'setting', 'preferences'] },
  { route: '/notifications', screenName: 'Notifications', keywords: ['notifications', 'notification', 'alerts'] },
  { route: '/transactions/new', screenName: 'New Transaction', keywords: ['new transaction', 'add screen', 'transaction form'] },
  { route: '/(tabs)/more', screenName: 'More', keywords: ['more', 'menu', 'tools'] },
  { route: '/(tabs)', screenName: 'Home', keywords: ['home', 'dashboard', 'main screen'] },
];

const NAV_VERB_PATTERN =
  /\b(open|show|go to|take me to|navigate to|view|switch to|jump to|kholo|dikhao|chalo|jao)\b/i;

const CONFIRM_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|save it|save|go ahead|do it|sure|ok|okay|proceed|haan|ha|ji|kar do|kardo|theek hai|thik hai|bilkul)\b/i;

const CANCEL_PATTERN =
  /\b(no|nope|cancel|stop|don't|dont|never mind|nevermind|abort|skip|nahi|nahin|mat karo|mat|ruko|rehne do)\b/i;

export function classifyConfirmationUtterance(text: string): 'confirm' | 'cancel' | 'other' {
  const clean = text.trim().toLowerCase();
  if (!clean) return 'other';
  if (CANCEL_PATTERN.test(clean)) return 'cancel';
  if (CONFIRM_PATTERN.test(clean)) return 'confirm';
  return 'other';
}

function parseAmount(raw: string): number | null {
  const normalized = raw.replace(/,/g, '');
  const kMatch = normalized.match(
    /(?:₹|\$|rs\.?|inr|rupees?|rupaye?)?\s*(\d+(?:\.\d+)?)\s*k\b/i
  );
  if (kMatch) {
    const val = Number.parseFloat(kMatch[1]) * 1000;
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : null;
  }

  const currencyFirst = normalized.match(
    /(?:₹|\$|rs\.?|inr)\s*(\d+(?:\.\d{1,2})?)/i
  );
  if (currencyFirst) {
    const val = Number.parseFloat(currencyFirst[1]);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  const currencyAfter = normalized.match(
    /(\d+(?:\.\d{1,2})?)\s*(?:rupees?|rupaye?|rs\.?|inr|bucks|dollars?)\b/i
  );
  if (currencyAfter) {
    const val = Number.parseFloat(currencyAfter[1]);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  const plain = normalized.match(/\b(\d+(?:\.\d{1,2})?)\b/);
  if (plain) {
    const val = Number.parseFloat(plain[1]);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  return null;
}

function matchCategory(
  text: string,
  categories: Category[],
  type: 'expense' | 'income'
): Category | undefined {
  const lower = text.toLowerCase();
  const visible = categories.filter((c) => !c.hidden && !c.deletedAt);
  const typed = visible.filter((c) => c.type === type);
  const pool = typed.length > 0 ? typed : visible;

  const exact = pool.find((c) => lower.includes(c.name.toLowerCase()));
  if (exact) return exact;

  const aliases: Record<string, string[]> = {
    food: ['coffee', 'tea', 'chai', 'lunch', 'dinner', 'breakfast', 'snack', 'pizza', 'burger', 'swiggy', 'zomato', 'restaurant', 'cafe', 'meal'],
    groceries: ['grocery', 'groceries', 'milk', 'vegetables', 'veggies', 'fruits', 'bigbasket', 'blinkit', 'zepto', 'mart'],
    transport: ['uber', 'ola', 'cab', 'taxi', 'auto', 'metro', 'bus', 'train', 'flight', 'fuel', 'petrol', 'diesel', 'rapido'],
    shopping: ['amazon', 'flipkart', 'myntra', 'clothes', 'shoes', 'mall', 'order', 'bought', 'purchase'],
    entertainment: ['movie', 'cinema', 'netflix', 'spotify', 'game', 'concert', 'prime'],
    bills: ['electricity', 'water', 'wifi', 'internet', 'recharge', 'mobile', 'phone', 'rent', 'bill'],
    health: ['doctor', 'medicine', 'pharmacy', 'hospital', 'gym', 'clinic'],
    salary: ['salary', 'paycheck', 'stipend', 'wages', 'payroll'],
    freelance: ['freelance', 'client', 'project', 'invoice', 'bonus'],
  };

  for (const [key, words] of Object.entries(aliases)) {
    if (words.some((w) => lower.includes(w))) {
      const found = pool.find((c) => c.name.toLowerCase().includes(key));
      if (found) return found;
    }
  }

  return pool[0];
}

function getDefaultAccount(accounts: Account[]): Account | undefined {
  return accounts.find((a) => !a.archivedAt && !a.deletedAt) ?? accounts[0];
}

function extractLabelAfterKeywords(text: string, fallback: string): string {
  const cleaned = text
    .replace(/(?:₹|\$|rs\.?|inr)\s*[\d,]+(?:\.\d+)?k?/gi, ' ')
    .replace(/[\d,]+(?:\.\d+)?\s*(?:rupees?|rupaye?|rs\.?|inr|k\b|dollars?|bucks)/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\b/g, ' ')
    .replace(
      /\b(please|can you|could you|add|create|log|record|new|my|a|an|the|for|on|to|of|in|expense|income|spent|paid|bought|received|earned|kharch|mila|goal|save|saving|budget|limit|loan|lent|borrowed|udhaar|subscription|subscribe|monthly|yearly|annual|every|month|year|from|with|rupees?|rupaye?)\b/gi,
      ' '
    )
    .replace(/[^a-zA-Z0-9\s'&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return fallback;
  return cleaned
    .split(' ')
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function futureDateISO(monthsAhead: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + monthsAhead);
  return localDateISO(d).slice(0, 10);
}

function matchTransaction(text: string, transactions: EnrichedTransaction[]): EnrichedTransaction | undefined {
  const lower = text.toLowerCase();
  const active = transactions.filter((t) => !t.deletedAt);
  if (active.length === 0) return undefined;

  if (/\b(last|latest|recent|previous|pichla|pichli)\b/i.test(lower)) {
    return active[0];
  }

  return (
    active.find(
      (t) =>
        (t.merchant && lower.includes(t.merchant.toLowerCase())) ||
        (t.note && t.note.trim().length > 2 && lower.includes(t.note.toLowerCase())) ||
        (t.categoryName && lower.includes(t.categoryName.toLowerCase()))
    ) ?? active[0]
  );
}

function detectNavigation(lower: string): AgentNavigationTarget | null {
  const hasNavVerb = NAV_VERB_PATTERN.test(lower);
  const words = lower.split(/\s+/).filter(Boolean);
  const isBareScreenName = words.length <= 2;

  if (!hasNavVerb && !isBareScreenName) return null;

  for (const def of ROUTE_TABLE) {
    if (def.keywords.some((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))) {
      return {
        route: def.route,
        screenName: def.screenName,
        spokenNarration: `Opening ${def.screenName} for you.`,
      };
    }
  }
  return null;
}

function detectGreeting(lower: string): boolean {
  const trimmed = lower.replace(/[!?.,]/g, '').trim();
  return /^(hi|hello|hey|namaste|namaskar|vanakkam|how are you|kaise ho|kaisi ho|good morning|good afternoon|good evening|hii+|sup)$/.test(
    trimmed
  );
}

export interface AgentPlanContext {
  mode?: AssistantMode;
  history?: AIChatMessage[];
}

/**
 * Plans one agent turn.
 * - Safe screen navigation returns `navigation` (executes immediately).
 * - ALL money mutations return `proposal` and NEVER write to SQLite here.
 * - Analytical finance questions fall through to `generateAssistantReply`.
 */
export async function planAgentTurn(
  rawText: string,
  context: AgentPlanContext = {}
): Promise<AgentTurnResult> {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  if (!text) {
    return {
      replyText: 'Tell me what you need — I can open screens, track spending, or add an entry.',
      followUps: ['Open Goals', 'Analyze my spending', 'Add ₹250 coffee expense'],
    };
  }

  // 1. Greeting
  if (detectGreeting(lower)) {
    return {
      replyText:
        "I'm doing great! Ask me to open any screen like Goals or Loans, analyze your spending, or add an expense.",
      followUps: ['Open Goals', 'Analyze my spending', 'Add ₹250 coffee expense'],
    };
  }

  const finance = useFinanceStore.getState();
  const defaultAccount = getDefaultAccount(finance.accounts);

  // 2. Delete transaction (destructive — confirmation required)
  if (/\b(delete|remove|undo|hatao|mitao)\b/i.test(lower) && /\b(transaction|expense|income|entry|last|latest|recent|payment|kharch)\b/i.test(lower)) {
    const target = matchTransaction(text, finance.transactions);
    if (!target) {
      return {
        replyText: "I couldn't find any transaction to delete yet.",
        statusNote: 'No matching transaction',
      };
    }
    const label = target.merchant || target.note || target.categoryName || 'Transaction';
    const amt = formatCurrency(Math.abs(target.amount));
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'delete_transaction',
      title: 'Delete Transaction',
      summary: `Remove ${label} (${amt})`,
      details: [
        { label: 'Entry', value: label },
        { label: 'Amount', value: amt },
        { label: 'Type', value: target.type },
      ],
      spokenConfirmation: `Should I permanently delete ${label} for ${amt}? Say confirm or cancel.`,
      destructive: true,
      targetRoute: '/(tabs)/analytics?tab=transactions',
      payload: { id: target.id, label, amount: target.amount },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 3. Edit / update transaction (confirmation required)
  if (/\b(edit|update|change|modify|badlo)\b/i.test(lower) && /\b(transaction|expense|income|entry|last|latest|recent|amount|to)\b/i.test(lower)) {
    const newAmount = parseAmount(text);
    const target = matchTransaction(text, finance.transactions);
    if (!target) {
      return {
        replyText: "I couldn't find a transaction to edit. Try saying add expense first.",
        statusNote: 'No matching transaction',
      };
    }
    if (!newAmount) {
      return {
        replyText: 'Tell me the new amount you want to set, like "Update last transaction to ₹400".',
        statusNote: 'Amount needed',
      };
    }
    const label = target.merchant || target.note || target.categoryName || 'Transaction';
    const oldAmt = formatCurrency(Math.abs(target.amount));
    const nextAmt = formatCurrency(newAmount);
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'edit_transaction',
      title: 'Update Transaction',
      summary: `Change ${label} from ${oldAmt} to ${nextAmt}`,
      details: [
        { label: 'Entry', value: label },
        { label: 'Before', value: oldAmt },
        { label: 'After', value: nextAmt },
      ],
      spokenConfirmation: `Update ${label} from ${oldAmt} to ${nextAmt}? Please confirm before I save.`,
      targetRoute: '/(tabs)/analytics?tab=transactions',
      payload: { id: target.id, amount: newAmount, label, type: target.type, categoryId: target.categoryId },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 4. Create goal (confirmation required)
  if (/\b(create|add|new|start|set)\b/i.test(lower) && /\b(goal|saving target|savings goal|target)\b/i.test(lower)) {
    const amount = parseAmount(text);
    if (!amount) {
      return {
        replyText: 'Tell me the goal name and target amount, like "Create goal Laptop for ₹60,000".',
        statusNote: 'Target amount needed',
      };
    }
    const name = extractLabelAfterKeywords(text, 'Savings Goal');
    const targetDate = futureDateISO(6);
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'create_goal',
      title: 'Create Goal',
      summary: `Save ${formatCurrency(amount)} for ${name}`,
      details: [
        { label: 'Goal', value: name },
        { label: 'Target', value: formatCurrency(amount) },
        { label: 'By', value: targetDate },
      ],
      spokenConfirmation: `Create a goal called ${name} with a target of ${formatCurrency(amount)}? Say confirm to save.`,
      targetRoute: '/goals',
      payload: { name, target: amount, targetDate },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 5. Set budget limit (confirmation required)
  if (/\b(set|change|update|create|add)\b/i.test(lower) && /\b(budget|limit|cap)\b/i.test(lower)) {
    const limit = parseAmount(text);
    if (!limit) {
      return {
        replyText: 'Tell me the category and limit, like "Set Food budget to ₹8,000".',
        statusNote: 'Budget amount needed',
      };
    }
    const category = matchCategory(text, finance.categories, 'expense');
    if (!category) {
      return {
        replyText: 'I could not find a matching category for that budget.',
        statusNote: 'Category needed',
      };
    }
    const month = localMonthKey();
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'set_budget',
      title: 'Set Budget Limit',
      summary: `${category.name} limit: ${formatCurrency(limit)} / month`,
      details: [
        { label: 'Category', value: category.name },
        { label: 'Limit', value: formatCurrency(limit) },
        { label: 'Month', value: month },
      ],
      spokenConfirmation: `Set your ${category.name} budget to ${formatCurrency(limit)} for this month? Say confirm to save.`,
      targetRoute: '/(tabs)/analytics?tab=budget',
      payload: { categoryId: category.id, categoryName: category.name, month, limit },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 6. Create loan (confirmation required)
  if (/\b(add|create|log|record|new)\b/i.test(lower) && /\b(loan|lent|borrowed|udhaar)\b/i.test(lower)) {
    const amount = parseAmount(text);
    if (!amount) {
      return {
        replyText: 'Tell me who and how much, like "Add loan lent ₹2,000 to Rahul".',
        statusNote: 'Loan amount needed',
      };
    }
    const direction: 'owed' | 'owe' = /\b(borrowed|took|owe|liya)\b/i.test(lower) ? 'owe' : 'owed';
    const isLent = direction === 'owed';
    const name = extractLabelAfterKeywords(text, 'Friend');
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'create_loan',
      title: isLent ? 'Add Money Lent' : 'Add Money Borrowed',
      summary: `${isLent ? 'Lent' : 'Borrowed'} ${formatCurrency(amount)} · ${name}`,
      details: [
        { label: 'Person', value: name },
        { label: 'Direction', value: isLent ? 'Lent' : 'Borrowed' },
        { label: 'Amount', value: formatCurrency(amount) },
      ],
      spokenConfirmation: `Record ${isLent ? 'money lent to' : 'money borrowed from'} ${name} for ${formatCurrency(amount)}? Confirm to save.`,
      targetRoute: '/loans',
      payload: { direction, name, amount },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 7. Create subscription (confirmation required)
  if (/\b(add|create|log|new)\b/i.test(lower) && /\b(subscription|subscribe|recurring)\b/i.test(lower)) {
    const amount = parseAmount(text);
    if (!amount) {
      return {
        replyText: 'Tell me the subscription name and cost, like "Add Netflix subscription ₹649 monthly".',
        statusNote: 'Subscription cost needed',
      };
    }
    if (!defaultAccount) {
      return {
        replyText: 'Please create an account first so I can link this subscription.',
        statusNote: 'Account required',
      };
    }
    const interval: 'monthly' | 'yearly' = /\b(year|yearly|annual|annually)\b/i.test(lower)
      ? 'yearly'
      : 'monthly';
    const name = extractLabelAfterKeywords(text, 'Subscription');
    const category = matchCategory(text, finance.categories, 'expense');
    const nextDue = localDateISO().slice(0, 10);
    const proposal: AgentMoneyProposal = {
      id: generateUUID(),
      kind: 'create_subscription',
      title: 'Add Subscription',
      summary: `${name} · ${formatCurrency(amount)} / ${interval === 'yearly' ? 'yr' : 'mo'}`,
      details: [
        { label: 'Name', value: name },
        { label: 'Amount', value: formatCurrency(amount) },
        { label: 'Billing', value: interval },
        { label: 'Account', value: defaultAccount.name },
      ],
      spokenConfirmation: `Add a ${interval} subscription for ${name} at ${formatCurrency(amount)}? Say confirm to save.`,
      targetRoute: '/subscriptions',
      payload: {
        name,
        amount,
        interval,
        nextDue,
        accountId: defaultAccount.id,
        categoryId: category?.id ?? null,
      },
    };
    return {
      replyText: proposal.spokenConfirmation,
      statusNote: 'Waiting for confirmation',
      proposal,
    };
  }

  // 8. Add transaction (expense / income — confirmation required)
  const isAddExpense = /\b(add|log|record|spent|paid|bought|purchase|expense|kharch)\b/i.test(lower);
  const isAddIncome = /\b(income|salary|received|earned|got paid|bonus|mila)\b/i.test(lower);
  if ((isAddExpense || isAddIncome) && !/\b(how much|total|analyze|analysis|summary|breakdown|show|open)\b/i.test(lower)) {
    const amount = parseAmount(text);
    if (amount) {
      if (!defaultAccount) {
        return {
          replyText: 'Please add an account first before logging a transaction.',
          statusNote: 'Account required',
        };
      }
      const txType: 'expense' | 'income' = isAddIncome && !/\b(expense|spent|paid|bought)\b/i.test(lower)
        ? 'income'
        : 'expense';
      const category = matchCategory(text, finance.categories, txType);
      const label = extractLabelAfterKeywords(
        text,
        category?.name ?? (txType === 'income' ? 'Income' : 'Expense')
      );
      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'add_transaction',
        title: txType === 'income' ? 'Add Income' : 'Add Expense',
        summary: `${label} · ${formatCurrency(amount)}`,
        details: [
          { label: 'Type', value: txType === 'income' ? 'Income' : 'Expense' },
          { label: 'Title', value: label },
          { label: 'Amount', value: formatCurrency(amount) },
          { label: 'Category', value: category?.name ?? 'General' },
          { label: 'Account', value: defaultAccount.name },
        ],
        spokenConfirmation: `Should I add ${txType === 'income' ? 'an income' : 'an expense'} of ${formatCurrency(amount)} for ${label} under ${category?.name ?? 'General'}? Say confirm or cancel.`,
        targetRoute: '/(tabs)/analytics?tab=transactions',
        payload: {
          accountId: defaultAccount.id,
          categoryId: category?.id ?? null,
          type: txType,
          amount,
          date: localDateISO(),
          note: label,
          merchant: label,
        },
      };
      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }
  }

  // 9. Connectors awareness (Gmail, Google Calendar, Google Drive, SMS/UPI, Bank Statement, WhatsApp)
  const mentionedConnector = AI_CONNECTORS.find((c) => {
    const tokens = [c.name.toLowerCase(), c.id.replace(/_/g, ' ')];
    if (c.id === 'sms_upi') tokens.push('sms', 'upi');
    if (c.id === 'whatsapp_receipts') tokens.push('whatsapp');
    if (c.id === 'google_calendar') tokens.push('gcal');
    if (c.id === 'google_drive') tokens.push('gdrive');
    return tokens.some((tok) => lower.includes(tok));
  });
  if (mentionedConnector) {
    const isConnected = useAiConnectorsStore.getState().connected[mentionedConnector.id];
    const wantsDisconnect = /\b(disconnect|disable|unlink|turn off|switch off|remove|stop)\b/i.test(lower);
    const wantsConnect = /\b(connect|enable|link|turn on|switch on|activate|setup|set up)\b/i.test(lower);

    if (wantsDisconnect || wantsConnect) {
      const nextConnected = wantsDisconnect ? false : true;
      return {
        replyText: nextConnected
          ? `Connecting ${mentionedConnector.name} for you.`
          : `Disconnecting ${mentionedConnector.name} for you.`,
        statusNote: nextConnected
          ? `Connected ${mentionedConnector.name}`
          : `Disconnected ${mentionedConnector.name}`,
        connectorAction: {
          connectorId: mentionedConnector.id,
          name: mentionedConnector.name,
          connected: nextConnected,
        },
        followUps: ['Analyze my spending', 'Open Goals'],
      };
    }

    if (isConnected) {
      return {
        replyText: `${mentionedConnector.name} is connected! ${mentionedConnector.description}. You can ask me to analyze spending, log expenses, or review upcoming bills.`,
        statusNote: `${mentionedConnector.name} active`,
        followUps: ['Analyze my spending', 'Open Subscriptions', 'Add ₹250 coffee expense'],
      };
    }
    return {
      replyText: `${mentionedConnector.name} isn't connected yet. Tap the + button below → Connectors to connect ${mentionedConnector.name} right inside the chat.`,
      statusNote: `Connect ${mentionedConnector.name}`,
      followUps: [`Connect ${mentionedConnector.name}`, 'Open Goals', 'Analyze my spending'],
    };
  }
  if (/\b(connectors?|connected apps|integrations?)\b/i.test(lower)) {
    const activeNames = AI_CONNECTORS.filter(
      (c) => useAiConnectorsStore.getState().connected[c.id]
    ).map((c) => c.name);
    return {
      replyText:
        activeNames.length > 0
          ? `Connected right now: ${activeNames.join(', ')}. Tap + → Connectors anytime to manage them.`
          : 'No connectors are linked yet. Tap + → Connectors to link Gmail, Google Calendar, Google Drive, SMS/UPI, and more.',
      statusNote: 'Connectors',
      followUps: ['Analyze my spending', 'Open Goals'],
    };
  }

  // 10. Safe screen navigation (executes immediately + narrates)
  const navTarget = detectNavigation(lower);
  if (navTarget) {
    return {
      replyText: navTarget.spokenNarration,
      statusNote: `Opened ${navTarget.screenName}`,
      navigation: navTarget,
      followUps: ['Analyze my spending', 'Check my budget', 'Open Home'],
    };
  }

  // 11. Financial Q&A fallback via existing localAssistant
  const reply = await generateAssistantReply(text, {
    mode: context.mode ?? 'assistant',
    summary: finance.summary,
    accounts: finance.accounts,
    categories: finance.categories,
    cycleStartDay: finance.cycleStartDay,
    history: context.history ?? [],
  });

  return {
    replyText: reply.text,
    card: reply.card,
    followUps: reply.followUps,
  };
}

/**
 * Builds a PII-free, bounded snapshot of the user's current finance state
 * for sending to the FastAPI / Sarvam AI backend.
 */
export function buildFinanceContextSnapshot(): FinanceContextSnapshot {
  const finance = useFinanceStore.getState();
  const connectorState = useAiConnectorsStore.getState().connected;

  const accounts = finance.accounts
    .filter((a) => !a.archivedAt && !a.deletedAt)
    .slice(0, 10)
    .map((a) => {
      const maybeBalance = (a as Account & { balance?: number }).balance;
      return {
        name: a.name,
        type: a.type,
        balance: typeof maybeBalance === 'number' && Number.isFinite(maybeBalance)
          ? maybeBalance
          : a.initialBalance,
      };
    });

  const categories = finance.categories
    .filter((c) => !c.hidden && !c.deletedAt)
    .slice(0, 25)
    .map((c) => ({
      name: c.name,
      type: c.type,
    }));

  const recentTransactions = finance.transactions
    .filter((t) => !t.deletedAt)
    .slice(0, 8)
    .map((t) => ({
      id: t.id,
      title: (
        t.merchant?.trim() ||
        t.categoryName?.trim() ||
        t.note?.trim() ||
        (t.type === 'income' ? 'Income' : t.type === 'transfer' ? 'Transfer' : 'Expense')
      ).slice(0, 60),
      amount: Math.abs(t.amount),
      type: t.type,
      category: t.categoryName?.trim() || 'General',
      date: t.date ? t.date.slice(0, 10) : undefined,
    }));

  const connectors = AI_CONNECTORS.map((c) => ({
    id: c.id,
    name: c.name,
    connected: Boolean(connectorState[c.id]),
  }));

  return {
    currency: finance.currencyCode || 'INR',
    totalBalance: finance.summary?.totalBalance ?? 0,
    monthlyIncome: finance.summary?.monthlyIncome ?? 0,
    monthlyExpense: finance.summary?.monthlyExpense ?? 0,
    safeToSpend: finance.summary?.safeToSpend ?? 0,
    accounts,
    categories,
    recentTransactions,
    connectors,
  };
}

/**
 * Enriches the synchronous finance context snapshot with live SQLite reads
 * for budgets, goals, loans, and subscriptions. Each query is independently
 * guarded so partial mocks or offline schema states never throw.
 */
export async function buildFullFinanceContextSnapshot(): Promise<FinanceContextSnapshot> {
  const base = buildFinanceContextSnapshot();
  const monthKey = localMonthKey();

  const [budgetsResult, goalsResult, loansResult, rulesResult] = await Promise.allSettled([
    (async () => {
      try {
        return await getBudgetRows(monthKey);
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        return await getGoals();
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        return await getLoans();
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        return await listRecurringRules();
      } catch {
        return [];
      }
    })(),
  ]);

  const rawBudgets = budgetsResult.status === 'fulfilled' ? budgetsResult.value : [];
  const rawGoals = goalsResult.status === 'fulfilled' ? goalsResult.value : [];
  const rawLoans = loansResult.status === 'fulfilled' ? loansResult.value : [];
  const rawRules = rulesResult.status === 'fulfilled' ? rulesResult.value : [];

  const budgets = rawBudgets
    .filter((b) => b.limit > 0 || b.spent > 0)
    .slice(0, 20)
    .map((b) => ({
      category: b.name,
      spent: b.spent,
      limit: b.limit,
      remaining: Math.max(0, b.limit - b.spent),
    }));

  const goals = rawGoals
    .filter((g) => !g.deletedAt)
    .slice(0, 15)
    .map((g) => ({
      name: g.name,
      saved: g.saved,
      target: g.target,
      targetDate: g.targetDate,
    }));

  const loans = rawLoans
    .filter((l) => !l.deletedAt)
    .slice(0, 20)
    .map((l) => ({
      name: l.name,
      direction: l.direction,
      amount: l.amount,
      settled: Boolean(l.settledAt),
    }));

  const subscriptions = rawRules
    .filter((r) => !r.deletedAt)
    .slice(0, 20)
    .map((r) => ({
      name: r.name,
      amount: r.amount,
      interval: r.interval,
      nextDue: r.nextDue,
      kind: r.kind,
      active: Boolean(r.active),
    }));

  return {
    ...base,
    budgets,
    goals,
    loans,
    subscriptions,
  };
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
  }
  if (typeof value === 'string') {
    const parsed = parseAmount(value);
    return parsed !== null && Number.isFinite(parsed) && parsed > 0
      ? Math.round(parsed * 100) / 100
      : null;
  }
  return null;
}

function findAccountByNameOrDefault(
  accounts: Account[],
  nameHint: string | null
): Account | undefined {
  const active = accounts.filter((a) => !a.archivedAt && !a.deletedAt);
  if (nameHint) {
    const lower = nameHint.toLowerCase();
    const exact = active.find((a) => a.name.toLowerCase() === lower);
    if (exact) return exact;
    const partial = active.find((a) => a.name.toLowerCase().includes(lower));
    if (partial) return partial;
  }
  return getDefaultAccount(accounts);
}

function resolveRemoteRoute(args: Record<string, unknown>): AgentNavigationTarget | null {
  const rawRoute = asNonEmptyString(args.route) ?? asNonEmptyString(args.path);
  const rawScreen =
    asNonEmptyString(args.screen) ??
    asNonEmptyString(args.screen_name) ??
    asNonEmptyString(args.target) ??
    asNonEmptyString(args.name);

  if (rawRoute) {
    const exact = ROUTE_TABLE.find((def) => def.route === rawRoute);
    if (exact) {
      return {
        route: exact.route,
        screenName: exact.screenName,
        spokenNarration: `Opening ${exact.screenName} for you.`,
      };
    }
    if (rawRoute.startsWith('/')) {
      const normalized = rawRoute.toLowerCase();
      const matched = ROUTE_TABLE.find(
        (def) => def.route.toLowerCase() === normalized || normalized.startsWith(def.route.toLowerCase())
      );
      if (matched) {
        return {
          route: rawRoute,
          screenName: rawScreen ?? matched.screenName,
          spokenNarration: `Opening ${rawScreen ?? matched.screenName} for you.`,
        };
      }
    }
  }

  if (rawScreen) {
    const lower = rawScreen.toLowerCase();
    const matched = ROUTE_TABLE.find(
      (def) =>
        def.screenName.toLowerCase() === lower ||
        def.keywords.some((kw) => lower === kw || lower.includes(kw))
    );
    if (matched) {
      return {
        route: matched.route,
        screenName: matched.screenName,
        spokenNarration: `Opening ${matched.screenName} for you.`,
      };
    }
  }

  return null;
}

/**
 * Maps a remote Sarvam tool call into the exact same safe AgentNavigationTarget
 * or confirmation-gated AgentMoneyProposal used by planAgentTurn().
 * NEVER mutates SQLite or useFinanceStore directly.
 */
export function planFromRemoteToolCall(
  toolName: string,
  args: Record<string, unknown>
): AgentTurnResult | null {
  const finance = useFinanceStore.getState();

  switch (toolName) {
    case 'navigate_screen': {
      const nav = resolveRemoteRoute(args);
      if (!nav) return null;
      return {
        replyText: nav.spokenNarration,
        statusNote: `Opened ${nav.screenName}`,
        navigation: nav,
      };
    }

    case 'connect_or_toggle_integration': {
      const connectorId = asNonEmptyString(args.connector_id);
      if (!connectorId || typeof args.connected !== 'boolean') return null;
      const meta = AI_CONNECTORS.find((c) => c.id === connectorId);
      if (!meta) return null;
      const connected = args.connected;
      return {
        replyText: connected
          ? `Connected ${meta.name} for you.`
          : `Disconnected ${meta.name} for you.`,
        statusNote: connected ? `Connected ${meta.name}` : `Disconnected ${meta.name}`,
        connectorAction: {
          connectorId: meta.id,
          name: meta.name,
          connected,
        },
      };
    }

    case 'propose_add_transaction': {
      const amount = asPositiveNumber(args.amount);
      if (!amount) return null;

      const rawType = (asNonEmptyString(args.type) ?? 'expense').toLowerCase();
      const txType: 'expense' | 'income' = rawType === 'income' ? 'income' : 'expense';
      const account = findAccountByNameOrDefault(
        finance.accounts,
        asNonEmptyString(args.account) ?? asNonEmptyString(args.account_name)
      );
      if (!account) {
        return {
          replyText: 'Please add an account first before logging a transaction.',
          statusNote: 'Account required',
        };
      }

      const categoryHint =
        asNonEmptyString(args.category) ?? asNonEmptyString(args.category_name) ?? '';
      const rawTitle =
        asNonEmptyString(args.title) ??
        asNonEmptyString(args.merchant) ??
        asNonEmptyString(args.note) ??
        asNonEmptyString(args.description);

      const category = matchCategory(
        `${categoryHint} ${rawTitle ?? ''}`.trim(),
        finance.categories,
        txType
      );
      const label = rawTitle ?? category?.name ?? (txType === 'income' ? 'Income' : 'Expense');
      const dateStr = asNonEmptyString(args.date) ?? localDateISO();

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'add_transaction',
        title: txType === 'income' ? 'Add Income' : 'Add Expense',
        summary: `${label} · ${formatCurrency(amount)}`,
        details: [
          { label: 'Type', value: txType === 'income' ? 'Income' : 'Expense' },
          { label: 'Title', value: label },
          { label: 'Amount', value: formatCurrency(amount) },
          { label: 'Category', value: category?.name ?? 'General' },
          { label: 'Account', value: account.name },
        ],
        spokenConfirmation: `Should I add ${txType === 'income' ? 'an income' : 'an expense'} of ${formatCurrency(amount)} for ${label} under ${category?.name ?? 'General'}? Say confirm or cancel.`,
        targetRoute: '/(tabs)/analytics?tab=transactions',
        payload: {
          accountId: account.id,
          categoryId: category?.id ?? null,
          type: txType,
          amount,
          date: dateStr,
          note: label,
          merchant: label,
        },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_edit_transaction': {
      const newAmount = asPositiveNumber(args.amount ?? args.new_amount);
      if (!newAmount) return null;

      const activeTxs = finance.transactions.filter((t) => !t.deletedAt);
      const idHint = asNonEmptyString(args.id) ?? asNonEmptyString(args.transaction_id);
      const queryHint =
        asNonEmptyString(args.target_query) ??
        asNonEmptyString(args.query) ??
        asNonEmptyString(args.target) ??
        asNonEmptyString(args.merchant) ??
        asNonEmptyString(args.title) ??
        'last';

      const target = idHint
        ? activeTxs.find((t) => t.id === idHint) ?? matchTransaction(queryHint, finance.transactions)
        : matchTransaction(queryHint, finance.transactions);

      if (!target) {
        return {
          replyText: "I couldn't find a transaction to edit. Try adding an expense first.",
          statusNote: 'No matching transaction',
        };
      }

      const rawType = asNonEmptyString(args.type)?.toLowerCase();
      const resolvedType: 'expense' | 'income' | 'transfer' =
        rawType === 'income' || rawType === 'expense' || rawType === 'transfer'
          ? rawType
          : target.type;
      const categoryHint =
        asNonEmptyString(args.category) ?? asNonEmptyString(args.category_name);
      const resolvedCategory =
        categoryHint && resolvedType !== 'transfer'
          ? matchCategory(categoryHint, finance.categories, resolvedType)
          : undefined;
      const label = target.merchant || target.note || target.categoryName || 'Transaction';
      const oldAmt = formatCurrency(Math.abs(target.amount));
      const nextAmt = formatCurrency(newAmount);

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'edit_transaction',
        title: 'Update Transaction',
        summary: `Change ${label} from ${oldAmt} to ${nextAmt}`,
        details: [
          { label: 'Entry', value: label },
          { label: 'Before', value: oldAmt },
          { label: 'After', value: nextAmt },
        ],
        spokenConfirmation: `Update ${label} from ${oldAmt} to ${nextAmt}? Please confirm before I save.`,
        targetRoute: '/(tabs)/analytics?tab=transactions',
        payload: {
          id: target.id,
          amount: newAmount,
          label,
          type: resolvedType,
          categoryId: resolvedCategory?.id ?? target.categoryId,
        },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_delete_transaction': {
      const activeTxs = finance.transactions.filter((t) => !t.deletedAt);
      const idHint = asNonEmptyString(args.id) ?? asNonEmptyString(args.transaction_id);
      const queryHint =
        asNonEmptyString(args.target_query) ??
        asNonEmptyString(args.query) ??
        asNonEmptyString(args.target) ??
        asNonEmptyString(args.merchant) ??
        asNonEmptyString(args.title) ??
        'last';

      const target = idHint
        ? activeTxs.find((t) => t.id === idHint) ?? matchTransaction(queryHint, finance.transactions)
        : matchTransaction(queryHint, finance.transactions);

      if (!target) {
        return {
          replyText: "I couldn't find any transaction to delete yet.",
          statusNote: 'No matching transaction',
        };
      }

      const label = target.merchant || target.note || target.categoryName || 'Transaction';
      const amt = formatCurrency(Math.abs(target.amount));

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'delete_transaction',
        title: 'Delete Transaction',
        summary: `Remove ${label} (${amt})`,
        details: [
          { label: 'Entry', value: label },
          { label: 'Amount', value: amt },
          { label: 'Type', value: target.type },
        ],
        spokenConfirmation: `Should I permanently delete ${label} for ${amt}? Say confirm or cancel.`,
        destructive: true,
        targetRoute: '/(tabs)/analytics?tab=transactions',
        payload: { id: target.id, label, amount: target.amount },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_create_goal': {
      const target = asPositiveNumber(args.target ?? args.target_amount ?? args.amount);
      if (!target) return null;

      const name = asNonEmptyString(args.name) ?? asNonEmptyString(args.title) ?? 'Savings Goal';
      const targetDate =
        asNonEmptyString(args.target_date) ?? asNonEmptyString(args.targetDate) ?? futureDateISO(6);

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'create_goal',
        title: 'Create Goal',
        summary: `Save ${formatCurrency(target)} for ${name}`,
        details: [
          { label: 'Goal', value: name },
          { label: 'Target', value: formatCurrency(target) },
          { label: 'By', value: targetDate },
        ],
        spokenConfirmation: `Create a goal called ${name} with a target of ${formatCurrency(target)}? Say confirm to save.`,
        targetRoute: '/goals',
        payload: { name, target, targetDate },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_set_budget': {
      const limit = asPositiveNumber(args.limit ?? args.amount);
      if (!limit) return null;

      const categoryHint =
        asNonEmptyString(args.category) ?? asNonEmptyString(args.category_name) ?? '';
      const category = matchCategory(categoryHint, finance.categories, 'expense');
      if (!category) {
        return {
          replyText: 'I could not find a matching category for that budget.',
          statusNote: 'Category needed',
        };
      }

      const month = asNonEmptyString(args.month) ?? localMonthKey();
      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'set_budget',
        title: 'Set Budget Limit',
        summary: `${category.name} limit: ${formatCurrency(limit)} / month`,
        details: [
          { label: 'Category', value: category.name },
          { label: 'Limit', value: formatCurrency(limit) },
          { label: 'Month', value: month },
        ],
        spokenConfirmation: `Set your ${category.name} budget to ${formatCurrency(limit)} for this month? Say confirm to save.`,
        targetRoute: '/(tabs)/analytics?tab=budget',
        payload: { categoryId: category.id, categoryName: category.name, month, limit },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_create_loan': {
      const amount = asPositiveNumber(args.amount);
      if (!amount) return null;

      const rawDir = (asNonEmptyString(args.direction) ?? 'owed').toLowerCase();
      const direction: 'owed' | 'owe' =
        rawDir === 'owe' || rawDir === 'borrowed' || rawDir === 'took' || rawDir === 'liya'
          ? 'owe'
          : 'owed';
      const isLent = direction === 'owed';
      const name =
        asNonEmptyString(args.name) ??
        asNonEmptyString(args.person) ??
        asNonEmptyString(args.counterparty) ??
        'Friend';

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'create_loan',
        title: isLent ? 'Add Money Lent' : 'Add Money Borrowed',
        summary: `${isLent ? 'Lent' : 'Borrowed'} ${formatCurrency(amount)} · ${name}`,
        details: [
          { label: 'Person', value: name },
          { label: 'Direction', value: isLent ? 'Lent' : 'Borrowed' },
          { label: 'Amount', value: formatCurrency(amount) },
        ],
        spokenConfirmation: `Record ${isLent ? 'money lent to' : 'money borrowed from'} ${name} for ${formatCurrency(amount)}? Confirm to save.`,
        targetRoute: '/loans',
        payload: { direction, name, amount },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    case 'propose_create_subscription': {
      const amount = asPositiveNumber(args.amount);
      if (!amount) return null;

      const account = findAccountByNameOrDefault(
        finance.accounts,
        asNonEmptyString(args.account) ?? asNonEmptyString(args.account_name)
      );
      if (!account) {
        return {
          replyText: 'Please create an account first so I can link this subscription.',
          statusNote: 'Account required',
        };
      }

      const rawInterval = (
        asNonEmptyString(args.interval) ??
        asNonEmptyString(args.billing_cycle) ??
        'monthly'
      ).toLowerCase();
      const interval: 'monthly' | 'yearly' =
        rawInterval.includes('year') || rawInterval.includes('annual') ? 'yearly' : 'monthly';
      const name =
        asNonEmptyString(args.name) ?? asNonEmptyString(args.title) ?? 'Subscription';
      const categoryHint =
        asNonEmptyString(args.category) ?? asNonEmptyString(args.category_name) ?? name;
      const category = matchCategory(categoryHint, finance.categories, 'expense');
      const nextDue =
        asNonEmptyString(args.next_due) ??
        asNonEmptyString(args.nextDue) ??
        localDateISO().slice(0, 10);

      const proposal: AgentMoneyProposal = {
        id: generateUUID(),
        kind: 'create_subscription',
        title: 'Add Subscription',
        summary: `${name} · ${formatCurrency(amount)} / ${interval === 'yearly' ? 'yr' : 'mo'}`,
        details: [
          { label: 'Name', value: name },
          { label: 'Amount', value: formatCurrency(amount) },
          { label: 'Billing', value: interval },
          { label: 'Account', value: account.name },
        ],
        spokenConfirmation: `Add a ${interval} subscription for ${name} at ${formatCurrency(amount)}? Say confirm to save.`,
        targetRoute: '/subscriptions',
        payload: {
          name,
          amount,
          interval,
          nextDue,
          accountId: account.id,
          categoryId: category?.id ?? null,
        },
      };

      return {
        replyText: proposal.spokenConfirmation,
        statusNote: 'Waiting for confirmation',
        proposal,
      };
    }

    default:
      return null;
  }
}

/**
 * Executes a previously proposed money-mutating action AFTER explicit user confirmation.
 */
export async function executeMoneyProposal(
  proposal: AgentMoneyProposal
): Promise<AgentExecutionResult> {
  const finance = useFinanceStore.getState();
  const p = proposal.payload;

  try {
    switch (proposal.kind) {
      case 'add_transaction': {
        await finance.addTransaction({
          accountId: String(p.accountId),
          categoryId: (p.categoryId as string | null) ?? null,
          type: p.type === 'income' ? 'income' : 'expense',
          amount: Number(p.amount),
          date: String(p.date || localDateISO()),
          note: (p.note as string | null) ?? null,
          merchant: (p.merchant as string | null) ?? null,
        });
        return {
          ok: true,
          spokenResult: `Done! I added ${proposal.summary}.`,
          statusNote: `Saved ${proposal.summary}`,
          navigateTo: proposal.targetRoute,
        };
      }
      case 'edit_transaction': {
        await finance.updateTransaction(String(p.id), {
          amount: Number(p.amount),
          type: p.type === 'income' ? 'income' : p.type === 'transfer' ? 'transfer' : 'expense',
          categoryId: (p.categoryId as string | null) ?? null,
        });
        return {
          ok: true,
          spokenResult: `Updated! ${proposal.summary}.`,
          statusNote: 'Transaction updated',
          navigateTo: proposal.targetRoute,
        };
      }
      case 'delete_transaction': {
        await finance.deleteTransaction(String(p.id));
        return {
          ok: true,
          spokenResult: `Deleted ${String(p.label)}. Your balance is updated.`,
          statusNote: 'Transaction deleted',
          navigateTo: proposal.targetRoute,
        };
      }
      case 'create_goal': {
        await createGoal({
          name: String(p.name),
          target: Number(p.target),
          targetDate: String(p.targetDate),
        });
        return {
          ok: true,
          spokenResult: `Goal created! ${proposal.summary}.`,
          statusNote: 'Goal created',
          navigateTo: proposal.targetRoute,
        };
      }
      case 'set_budget': {
        await setBudgetLimit(String(p.categoryId), String(p.month), Number(p.limit));
        return {
          ok: true,
          spokenResult: `Budget updated! ${proposal.summary}.`,
          statusNote: 'Budget updated',
          navigateTo: proposal.targetRoute,
        };
      }
      case 'create_loan': {
        await createLoan({
          direction: p.direction === 'owe' ? 'owe' : 'owed',
          name: String(p.name),
          amount: Number(p.amount),
        });
        return {
          ok: true,
          spokenResult: `Saved! ${proposal.summary}.`,
          statusNote: 'Loan saved',
          navigateTo: proposal.targetRoute,
        };
      }
      case 'create_subscription': {
        await createRecurringRule({
          name: String(p.name),
          amount: Number(p.amount),
          interval: p.interval === 'yearly' ? 'yearly' : 'monthly',
          nextDue: String(p.nextDue || localDateISO().slice(0, 10)),
          kind: 'subscription',
          accountId: String(p.accountId),
          categoryId: (p.categoryId as string | null) ?? null,
          type: 'expense',
        });
        return {
          ok: true,
          spokenResult: `Subscription added! ${proposal.summary}.`,
          statusNote: 'Subscription added',
          navigateTo: proposal.targetRoute,
        };
      }
      default:
        return {
          ok: false,
          spokenResult: "Sorry, I couldn't run that action.",
          statusNote: 'Action failed',
        };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Something went wrong.';
    return {
      ok: false,
      spokenResult: `I couldn't complete that: ${msg}`,
      statusNote: 'Action failed',
    };
  }
}
