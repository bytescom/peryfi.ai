import { currentBalances } from './currentBalances';
import { getActiveCurrency } from '@/utils/currencyPreference';
import { Theme } from '@/constants/theme';
import { getBudgetRows } from '@/db/queries/budgets';
import { getGoals } from '@/db/queries/goals';
import { getLoans } from '@/db/queries/loans';
import { listRecurringRules } from '@/db/queries/recurringRules';
import {
  getExpenseByCategory,
  getExpenseByMonth,
  getTopMerchants,
} from '@/db/queries/spending';
import type { Account, Category } from '@/db/types';
import {
  isAiBackendAvailable,
  sendChatMessage,
  type FinanceContextSnapshot,
} from '@/lib/aiClient';
import { AI_CONNECTORS, useAiConnectorsStore } from '@/stores/aiConnectorsStore';
import { localMonthKey } from '@/utils/dates';
import { formatCurrency } from '@/utils/formatters';
import { fromPaise, toPaise } from '@/utils/money';
import {
  getCycleBoundsForDate,
  getCycleBoundsForKey,
  shiftCycleKey,
} from '@/utils/monthlyCycle';
import type {
  AICardRow,
  AIChatMessage,
  AIRichCard,
  AssistantMode,
  AssistantModeMeta,
} from '../types';

export interface AssistantSummary {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  safeToSpend: number;
}

export interface AssistantContext {
  mode: AssistantMode;
  summary: AssistantSummary;
  accounts: Account[];
  categories: Category[];
  cycleStartDay: number;
  history: AIChatMessage[];
  model?: string;
}

export interface AssistantReply {
  text: string;
  card?: AIRichCard;
  followUps: string[];
}

export const ASSISTANT_MODES: AssistantModeMeta[] = [
  {
    id: 'assistant',
    label: 'peryfi.ai',
    subtitle: 'All-around insights across spending, budgets & savings',
    suggestions: [
      {
        label: 'Analyze my spending',
        prompt: 'Analyze my spending this month',
        icon: 'pie-chart',
      },
      {
        label: 'How can I save more?',
        prompt: 'How can I save more?',
        icon: 'help-circle',
      },
      {
        label: 'Check my budget',
        prompt: 'Check my budget',
        icon: 'search',
      },
    ],
  },
  {
    id: 'spending',
    label: 'Spending Analyst',
    subtitle: 'Deep dives into categories, merchants & trends',
    suggestions: [
      {
        label: 'Analyze my spending',
        prompt: 'Analyze my spending this month',
        icon: 'pie-chart',
      },
      {
        label: 'Where did I spend most?',
        prompt: 'Where did I spend most?',
        icon: 'search',
      },
      {
        label: 'Compare vs 3-month avg',
        prompt: 'Analyze my spending compared to my average',
        icon: 'sparkles',
      },
    ],
  },
  {
    id: 'budget',
    label: 'Budget Coach',
    subtitle: 'Track limits, catch overruns & plan monthly caps',
    suggestions: [
      {
        label: 'Check my budget',
        prompt: 'Check my budget',
        icon: 'search',
      },
      {
        label: 'Create a budget plan',
        prompt: 'Create a budget',
        icon: 'pie-chart',
      },
      {
        label: 'What is safe to spend?',
        prompt: 'What is safe to spend today?',
        icon: 'wallet',
      },
    ],
  },
  {
    id: 'savings',
    label: 'Savings Planner',
    subtitle: 'Find easy trims & accelerate your savings goals',
    suggestions: [
      {
        label: 'How can I save more?',
        prompt: 'How can I save more?',
        icon: 'help-circle',
      },
      {
        label: 'Check my savings goals',
        prompt: 'Check my savings goals',
        icon: 'target',
      },
      {
        label: 'Show my money pulse',
        prompt: 'Give me my money pulse',
        icon: 'sparkles',
      },
    ],
  },
];

export function getModeMeta(mode: AssistantMode): AssistantModeMeta {
  return ASSISTANT_MODES.find((m) => m.id === mode) ?? ASSISTANT_MODES[0];
}

function buildCategoryMap(categories: Category[]): Map<string, Category> {
  const map = new Map<string, Category>();
  for (const cat of categories) {
    map.set(cat.id, cat);
  }
  return map;
}

function getSafeCycle(cycleStartDay: number) {
  const validDay =
    Number.isInteger(cycleStartDay) && cycleStartDay >= 1 && cycleStartDay <= 31
      ? cycleStartDay
      : 1;
  return getCycleBoundsForDate(new Date(), validDay);
}

async function buildSpendingReply(context: AssistantContext): Promise<AssistantReply> {
  const validDay =
    Number.isInteger(context.cycleStartDay) &&
    context.cycleStartDay >= 1 &&
    context.cycleStartDay <= 31
      ? context.cycleStartDay
      : 1;
  const cycle = getSafeCycle(validDay);
  const categoryMap = buildCategoryMap(context.categories);

  const prevStartKey = shiftCycleKey(cycle.cycleKey, -3);
  const prevStart = getCycleBoundsForKey(prevStartKey, validDay);

  const [byCategory, byMonth] = await Promise.all([
    getExpenseByCategory(cycle.startISO, cycle.endISO),
    getExpenseByMonth(prevStart.startISO, cycle.startISO),
  ]);

  const totalPaise = byCategory.reduce((acc, item) => acc + toPaise(item.total), 0);

  if (totalPaise === 0) {
    return {
      text: `You haven't recorded any expenses in ${cycle.label} yet.`,
      card: {
        eyebrow: "Here's what I found",
        metricLabel: `Total spent · ${cycle.label}`,
        metricValue: formatCurrency(0),
        insight:
          'No expenses logged for this cycle so far. Add a transaction to unlock category breakdowns and 3-month trend comparisons.',
        action: { label: 'Log a transaction', route: '/transactions/new' },
      },
      followUps: ['What is safe to spend?', 'Check my budget'],
    };
  }

  const topItems = byCategory.slice(0, 4);
  const rows: AICardRow[] = topItems.map((item, idx) => {
    const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
    const itemPaise = toPaise(item.total);
    const pct = totalPaise > 0 ? Math.round((itemPaise / totalPaise) * 100) : 0;
    return {
      id: item.categoryId ?? `uncat-${idx}`,
      label: cat?.name ?? 'Other',
      value: formatCurrency(fromPaise(itemPaise)),
      meta: `· ${pct}%`,
      iconName: cat?.icon ?? 'wallet',
      color: cat?.color ?? Theme.colors.primary,
      tone: idx === 0 && pct >= 45 ? 'warning' : 'normal',
    };
  });

  const topCategoryName = rows[0]?.label ?? 'Other';
  const prevTotalPaise = byMonth.reduce((acc, m) => acc + toPaise(m.total), 0);
  const avgMonthCount = byMonth.length;

  let insight = `${topCategoryName} is your largest spending category this cycle.`;
  if (avgMonthCount > 0 && prevTotalPaise > 0) {
    const avgPaise = Math.round(prevTotalPaise / avgMonthCount);
    const diffPaise = totalPaise - avgPaise;
    const avgLabel = avgMonthCount === 1 ? 'last month' : `your ${avgMonthCount}-month average`;
    if (diffPaise > 0) {
      insight = `Your spending is ${formatCurrency(fromPaise(diffPaise))} higher than ${avgLabel}. ${topCategoryName} is the biggest contributor.`;
    } else if (diffPaise < 0) {
      insight = `Nice pace — your spending is ${formatCurrency(fromPaise(Math.abs(diffPaise)))} below ${avgLabel}. ${topCategoryName} leads this cycle.`;
    } else {
      insight = `Your spending is right in line with ${avgLabel}. ${topCategoryName} is the biggest contributor.`;
    }
  }

  return {
    text: `Here's your spending breakdown for ${cycle.label}.`,
    card: {
      eyebrow: "Here's what I found",
      metricLabel: `Total spent · ${cycle.label}`,
      metricValue: formatCurrency(fromPaise(totalPaise)),
      rows,
      insight,
      action: { label: 'See where you spent it', route: '/insights' },
    },
    followUps: ['Yes, show me.', 'Save more next month', 'Create a budget'],
  };
}

async function buildMerchantsReply(context: AssistantContext): Promise<AssistantReply> {
  const cycle = getSafeCycle(context.cycleStartDay);
  const merchants = await getTopMerchants(cycle.startISO, cycle.endISO);

  if (merchants.length === 0) {
    return {
      text: `No merchant expenses found in ${cycle.label} yet.`,
      card: {
        eyebrow: 'Top places you spent',
        metricLabel: cycle.label,
        metricValue: formatCurrency(0),
        insight:
          'Once you record expenses with merchants or notes, I will rank where your money goes most often.',
        action: { label: 'View all transactions', route: '/(tabs)/analytics?tab=transactions' },
      },
      followUps: ['Check my budget', 'How can I save more?'],
    };
  }

  const topMerchants = merchants.slice(0, 4);
  const topTotalPaise = merchants.reduce((acc, m) => acc + toPaise(m.total), 0);

  const rows: AICardRow[] = topMerchants.map((merchant, idx) => {
    const visitsLabel = merchant.visits === 1 ? '1 visit' : `${merchant.visits} visits`;
    return {
      id: `${merchant.name}-${idx}`,
      label: merchant.name,
      value: formatCurrency(fromPaise(toPaise(merchant.total))),
      meta: `· ${visitsLabel}`,
      iconName: 'shopping-bag',
      color: idx === 0 ? Theme.colors.primaryDeep : Theme.colors.primary,
      tone: 'normal',
    };
  });

  const leader = topMerchants[0];
  const insight = `${leader.name} tops your list with ${formatCurrency(fromPaise(toPaise(leader.total)))} across ${leader.visits} ${leader.visits === 1 ? 'visit' : 'visits'}.`;

  return {
    text: 'Here are the top places you spent this cycle.',
    card: {
      eyebrow: 'Top merchants',
      metricLabel: `Top ${merchants.length} total · ${cycle.label}`,
      metricValue: formatCurrency(fromPaise(topTotalPaise)),
      rows,
      insight,
      action: { label: 'View all transactions', route: '/(tabs)/analytics?tab=transactions' },
    },
    followUps: ['How can I save more?', 'Create a budget'],
  };
}

async function buildSavingsReply(context: AssistantContext): Promise<AssistantReply> {
  const cycle = getSafeCycle(context.cycleStartDay);
  const categoryMap = buildCategoryMap(context.categories);

  const [byCategory, goals] = await Promise.all([
    getExpenseByCategory(cycle.startISO, cycle.endISO),
    getGoals(),
  ]);

  const incomePaise = toPaise(context.summary.monthlyIncome);
  const expensePaise = toPaise(context.summary.monthlyExpense);
  const netPaise = incomePaise - expensePaise;
  const savingsRate =
    incomePaise > 0 ? Math.round((netPaise / incomePaise) * 100) : 0;

  const trimCandidates = byCategory.slice(0, 3);
  const totalTrimPaise = trimCandidates.reduce(
    (acc, item) => acc + Math.round(toPaise(item.total) * 0.15),
    0
  );

  const rows: AICardRow[] = trimCandidates.map((item, idx) => {
    const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
    const itemTrimPaise = Math.round(toPaise(item.total) * 0.15);
    return {
      id: item.categoryId ?? `trim-${idx}`,
      label: cat?.name ?? 'Other',
      value: `+${formatCurrency(fromPaise(itemTrimPaise))}`,
      meta: '· trim 15%',
      iconName: cat?.icon ?? 'piggy-bank',
      color: cat?.color ?? Theme.colors.growth,
      tone: 'positive',
    };
  });

  const activeGoals = goals.filter((g) => !g.deletedAt);
  let goalSummary = '';
  if (activeGoals.length > 0) {
    const remainingPaise = activeGoals.reduce(
      (acc, g) => acc + Math.max(0, toPaise(g.target) - toPaise(g.saved)),
      0
    );
    goalSummary = ` You have ${activeGoals.length} active ${activeGoals.length === 1 ? 'goal' : 'goals'} with ${formatCurrency(fromPaise(remainingPaise))} left to go.`;
  }

  let insight: string;
  if (rows.length === 0) {
    insight = `Track a few expenses this cycle and I'll pinpoint the easiest places to free up extra savings.${goalSummary}`;
  } else if (incomePaise > 0) {
    const cashflowLine =
      netPaise >= 0
        ? `You're saving ${savingsRate}% (${formatCurrency(fromPaise(netPaise))}) this cycle.`
        : `Expenses exceed income by ${formatCurrency(fromPaise(Math.abs(netPaise)))} this cycle.`;
    insight = `${cashflowLine} Trimming 15% from your top categories could free up ${formatCurrency(fromPaise(totalTrimPaise))} next month.${goalSummary}`;
  } else {
    insight = `Trimming 15% from your top categories could save ${formatCurrency(fromPaise(totalTrimPaise))} next month.${goalSummary}`;
  }

  return {
    text: "Here's a practical plan to keep more of what you earn.",
    card: {
      eyebrow: 'Savings opportunity',
      metricLabel: 'Potential monthly savings',
      metricValue: formatCurrency(fromPaise(totalTrimPaise)),
      rows: rows.length > 0 ? rows : undefined,
      insight,
      action: { label: 'Open savings goals', route: '/goals' },
    },
    followUps: ['Create a budget', 'Check my budget', 'Safe to spend?'],
  };
}

async function buildBudgetReply(
  context: AssistantContext,
  preferCreate: boolean
): Promise<AssistantReply> {
  const validDay =
    Number.isInteger(context.cycleStartDay) &&
    context.cycleStartDay >= 1 &&
    context.cycleStartDay <= 31
      ? context.cycleStartDay
      : 1;
  const cycle = getSafeCycle(validDay);
  const categoryMap = buildCategoryMap(context.categories);

  const budgetRows = await getBudgetRows(cycle.cycleKey, undefined, validDay);
  const activeBudgets = budgetRows.filter((b) => b.limit > 0);

  if (activeBudgets.length === 0 || preferCreate) {
    const expenses = await getExpenseByCategory(cycle.startISO, cycle.endISO);
    const topExpenses = expenses.slice(0, 3);
    const starterRows: AICardRow[] = topExpenses.map((item, idx) => {
      const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
      const spentPaise = toPaise(item.total);
      const suggestedPaise = Math.max(
        10000,
        Math.round((spentPaise * 0.9) / 10000) * 10000
      );
      return {
        id: item.categoryId ?? `suggest-${idx}`,
        label: cat?.name ?? 'Other',
        value: formatCurrency(fromPaise(suggestedPaise)),
        meta: '· -10%',
        iconName: cat?.icon ?? 'wallet',
        color: cat?.color ?? Theme.colors.primary,
        tone: 'positive',
      };
    });

    const suggestedTotalPaise = starterRows.reduce((acc, _row, idx) => {
      const spentPaise = toPaise(topExpenses[idx].total);
      return acc + Math.max(10000, Math.round((spentPaise * 0.9) / 10000) * 10000);
    }, 0);

    return {
      text:
        activeBudgets.length === 0
          ? "You don't have any budgets set yet — here's a starter plan."
          : 'Here is a trimmed budget plan based on your recent spending.',
      card: {
        eyebrow: 'Starter budget plan',
        metricLabel: 'Suggested monthly cap',
        metricValue: formatCurrency(fromPaise(suggestedTotalPaise)),
        rows: starterRows.length > 0 ? starterRows : undefined,
        insight:
          starterRows.length > 0
            ? 'These targets trim roughly 10% off your top spending categories so they stay realistic.'
            : 'Add a few expenses first, or open Budgets to set monthly caps for Food, Bills, and Shopping.',
        action: { label: 'Manage budgets', route: '/(tabs)/analytics?tab=budget' },
      },
      followUps: ['Analyze my spending', 'How can I save more?'],
    };
  }

  const totalSpentPaise = activeBudgets.reduce((acc, b) => acc + toPaise(b.spent), 0);
  const totalLimitPaise = activeBudgets.reduce((acc, b) => acc + toPaise(b.limit), 0);
  const overallPct =
    totalLimitPaise > 0 ? Math.round((totalSpentPaise / totalLimitPaise) * 100) : 0;

  const overCount = activeBudgets.filter((b) => toPaise(b.spent) > toPaise(b.limit)).length;
  const nearCount = activeBudgets.filter((b) => {
    const s = toPaise(b.spent);
    const l = toPaise(b.limit);
    return l > 0 && s <= l && s / l >= 0.8;
  }).length;

  const rows: AICardRow[] = activeBudgets.slice(0, 4).map((b) => {
    const s = toPaise(b.spent);
    const l = toPaise(b.limit);
    const ratio = l > 0 ? s / l : 0;
    const pct = Math.round(ratio * 100);
    const tone: AICardRow['tone'] =
      ratio > 1 ? 'danger' : ratio >= 0.8 ? 'warning' : 'positive';
    return {
      id: b.categoryId,
      label: b.name,
      value: `${formatCurrency(fromPaise(s))} / ${formatCurrency(fromPaise(l))}`,
      meta: `· ${pct}%`,
      iconName: b.icon,
      color: b.color,
      progress: Math.min(1, Math.max(0, ratio)),
      tone,
    };
  });

  let insight = `You've used ${overallPct}% of your total monthly budget across ${activeBudgets.length} ${activeBudgets.length === 1 ? 'category' : 'categories'}.`;
  if (overCount > 0) {
    insight = `${overCount} ${overCount === 1 ? 'budget is' : 'budgets are'} over limit right now. Review those categories first to stay on track.`;
  } else if (nearCount > 0) {
    insight = `All budgets are still under cap, though ${nearCount} ${nearCount === 1 ? 'is' : 'are'} above 80% used.`;
  }

  return {
    text: `Here's how your budgets look for ${cycle.label}.`,
    card: {
      eyebrow: 'Budget check',
      metricLabel: `${overallPct}% of ${formatCurrency(fromPaise(totalLimitPaise))}`,
      metricValue: formatCurrency(fromPaise(totalSpentPaise)),
      rows,
      insight,
      action: { label: 'Manage budgets', route: '/(tabs)/analytics?tab=budget' },
    },
    followUps: ['Analyze my spending', 'How can I save more?'],
  };
}

async function buildPulseReply(context: AssistantContext): Promise<AssistantReply> {
  const safePaise = toPaise(context.summary.safeToSpend);
  const balancePaise = toPaise(context.summary.totalBalance);
  const incomePaise = toPaise(context.summary.monthlyIncome);
  const expensePaise = toPaise(context.summary.monthlyExpense);
  const netPaise = incomePaise - expensePaise;

  const activeAccounts = context.accounts
    .filter((a) => !a.deletedAt && !a.archivedAt)
    .slice(0, 3);

  const rows: AICardRow[] = [
    {
      id: 'pulse-balance',
      label: 'Total balance',
      value: formatCurrency(fromPaise(balancePaise)),
      meta: `${activeAccounts.length} ${activeAccounts.length === 1 ? 'account' : 'accounts'}`,
      iconName: 'wallet',
      color: Theme.colors.primary,
      tone: 'normal',
    },
    {
      id: 'pulse-income',
      label: 'Monthly income',
      value: formatCurrency(fromPaise(incomePaise)),
      iconName: 'arrow-down-left',
      color: Theme.colors.growth,
      tone: 'positive',
    },
    {
      id: 'pulse-expense',
      label: 'Monthly expenses',
      value: formatCurrency(fromPaise(expensePaise)),
      iconName: 'arrow-up-right',
      color: Theme.colors.danger,
      tone: expensePaise > incomePaise && incomePaise > 0 ? 'danger' : 'normal',
    },
  ];

  const insight =
    netPaise >= 0
      ? `Net cashflow is +${formatCurrency(fromPaise(netPaise))} this cycle. After upcoming reserves, ${formatCurrency(fromPaise(safePaise))} is safe to spend.`
      : `Net cashflow is -${formatCurrency(fromPaise(Math.abs(netPaise)))} this cycle. Watch discretionary spending closely.`;

  return {
    text: "Here's your live money pulse.",
    card: {
      eyebrow: 'Money pulse',
      metricLabel: 'Safe to spend',
      metricValue: formatCurrency(fromPaise(safePaise)),
      rows,
      insight,
      action: { label: 'View accounts', route: '/accounts' },
    },
    followUps: ['Analyze my spending', 'Check my budget', 'How can I save more?'],
  };
}

async function buildGoalsReply(): Promise<AssistantReply> {
  const goals = (await getGoals()).filter((g) => !g.deletedAt);

  if (goals.length === 0) {
    return {
      text: "You haven't created any savings goals yet.",
      card: {
        eyebrow: 'Savings goals',
        metricLabel: 'Active goals',
        metricValue: '0',
        insight:
          'Creating a dedicated goal jar makes it much easier to set aside small amounts consistently.',
        action: { label: 'Create a goal', route: '/goals' },
      },
      followUps: ['How can I save more?', 'Check my budget'],
    };
  }

  const totalSavedPaise = goals.reduce((acc, g) => acc + toPaise(g.saved), 0);
  const totalTargetPaise = goals.reduce((acc, g) => acc + toPaise(g.target), 0);
  const overallPct =
    totalTargetPaise > 0 ? Math.round((totalSavedPaise / totalTargetPaise) * 100) : 0;

  const rows: AICardRow[] = goals.slice(0, 4).map((g) => {
    const saved = toPaise(g.saved);
    const target = toPaise(g.target);
    const ratio = target > 0 ? saved / target : 0;
    return {
      id: g.id,
      label: g.name,
      value: `${formatCurrency(fromPaise(saved))} / ${formatCurrency(fromPaise(target))}`,
      meta: `· ${Math.round(ratio * 100)}%`,
      iconName: 'target',
      color: Theme.colors.growth,
      progress: Math.min(1, Math.max(0, ratio)),
      tone: ratio >= 1 ? 'positive' : 'normal',
    };
  });

  const remainingPaise = Math.max(0, totalTargetPaise - totalSavedPaise);
  const insight = `You're ${overallPct}% of the way across ${goals.length} active ${goals.length === 1 ? 'goal' : 'goals'}, with ${formatCurrency(fromPaise(remainingPaise))} left to save.`;

  return {
    text: 'Here is your progress across your savings goals.',
    card: {
      eyebrow: 'Savings goals',
      metricLabel: `${overallPct}% of ${formatCurrency(fromPaise(totalTargetPaise))}`,
      metricValue: formatCurrency(fromPaise(totalSavedPaise)),
      rows,
      insight,
      action: { label: 'Manage goals', route: '/goals' },
    },
    followUps: ['How can I save more?', 'Analyze my spending'],
  };
}

async function buildChatFinanceContext(
  context: AssistantContext
): Promise<FinanceContextSnapshot> {
  const monthKey = localMonthKey();
  const balances = await currentBalances();
  const connectorState = useAiConnectorsStore.getState().connected;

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

  return {
    currency: getActiveCurrency().code,
    totalBalance: context.summary.totalBalance,
    monthlyIncome: context.summary.monthlyIncome,
    monthlyExpense: context.summary.monthlyExpense,
    safeToSpend: context.summary.safeToSpend,
    accounts: context.accounts
      .filter((a) => !a.archivedAt && !a.deletedAt)
      .slice(0, 10)
      .map((a) => {
        const maybeBalance = (a as Account & { balance?: number }).balance;
        return {
          name: a.name,
          type: a.type,
          balance:
            typeof maybeBalance === 'number' && Number.isFinite(maybeBalance)
              ? maybeBalance
              : balances.get(a.id),
        };
      }),
    categories: context.categories
      .filter((c) => !c.hidden && !c.deletedAt)
      .slice(0, 25)
      .map((c) => ({ name: c.name, type: c.type })),
    recentTransactions: [],
    budgets: rawBudgets
      .filter((b) => b.limit > 0 || b.spent > 0)
      .slice(0, 20)
      .map((b) => ({
        category: b.name,
        spent: b.spent,
        limit: b.limit,
        remaining: Math.max(0, b.limit - b.spent),
      })),
    goals: rawGoals
      .filter((g) => !g.deletedAt)
      .slice(0, 15)
      .map((g) => ({
        name: g.name,
        saved: g.saved,
        target: g.target,
        targetDate: g.targetDate,
      })),
    loans: rawLoans
      .filter((l) => !l.deletedAt)
      .slice(0, 20)
      .map((l) => ({
        name: l.name,
        direction: l.direction,
        amount: l.amount,
        settled: Boolean(l.settledAt),
      })),
    subscriptions: rawRules
      .filter((r) => !r.deletedAt)
      .slice(0, 20)
      .map((r) => ({
        name: r.name,
        amount: r.amount,
        interval: r.interval,
        nextDue: r.nextDue,
        kind: r.kind,
        active: Boolean(r.active),
      })),
    connectors: AI_CONNECTORS.map((c) => ({
      id: c.id,
      name: c.name,
      connected: Boolean(connectorState[c.id]),
    })),
  };
}

export async function generateAssistantReply(
  prompt: string,
  context: AssistantContext
): Promise<AssistantReply> {
  // Optional V2 remote backend hook — seamlessly falls back to local intelligence when offline.
  if (isAiBackendAvailable()) {
    try {
      const financeContext = await buildChatFinanceContext(context);
      const response = await sendChatMessage({
        messages: [
          ...context.history.map((m) => ({
            id: m.id,
            sender: m.sender,
            content: m.text,
            timestamp: m.timestamp,
          })),
          { sender: 'user', content: prompt },
        ],
        finance_context: financeContext,
        model: context.model,
      });
      return {
        text: response.message.content,
        followUps:
          response.suggested_followups?.length > 0
            ? response.suggested_followups
            : ['Analyze my spending', 'Check my budget'],
      };
    } catch {
      // Fallback to local engine below.
    }
  }

  const q = prompt.trim().toLowerCase();

  if (
    q.includes('yes, show me') ||
    q.includes('merchant') ||
    q.includes('where did i spend') ||
    q.includes('where i spent') ||
    q.includes('store') ||
    q.includes('shop')
  ) {
    return buildMerchantsReply(context);
  }

  if (q.includes('goal') || q.includes('jar') || q.includes('wishlist') || q.includes('target')) {
    return buildGoalsReply();
  }

  if (
    q.includes('budget') ||
    q.includes('limit') ||
    q.includes('cap') ||
    q.includes('overspend')
  ) {
    const preferCreate = q.includes('create') || q.includes('plan') || q.includes('suggest');
    return buildBudgetReply(context, preferCreate);
  }

  if (
    q.includes('save') ||
    q.includes('saving') ||
    q.includes('cut') ||
    q.includes('reduce') ||
    q.includes('tip') ||
    q.includes('trim')
  ) {
    return buildSavingsReply(context);
  }

  if (
    q.includes('spend') ||
    q.includes('spent') ||
    q.includes('expense') ||
    q.includes('analy') ||
    q.includes('breakdown') ||
    q.includes('month')
  ) {
    return buildSpendingReply(context);
  }

  if (
    q.includes('safe') ||
    q.includes('balance') ||
    q.includes('net worth') ||
    q.includes('account') ||
    q.includes('income') ||
    q.includes('pulse') ||
    q.includes('cash')
  ) {
    return buildPulseReply(context);
  }

  // Fallback honors the active assistant mode for a helpful pulse response.
  if (context.mode === 'spending') return buildSpendingReply(context);
  if (context.mode === 'budget') return buildBudgetReply(context, false);
  if (context.mode === 'savings') return buildSavingsReply(context);
  return buildPulseReply(context);
}
