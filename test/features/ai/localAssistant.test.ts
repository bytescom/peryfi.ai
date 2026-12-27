import * as spendingQueries from '@/db/queries/spending';
import * as budgetQueries from '@/db/queries/budgets';
import * as goalQueries from '@/db/queries/goals';
import * as aiClient from '@/lib/aiClient';
import { SHOW_AI_TAB_BUTTON } from '@/components/TabBar';
import { generateAssistantReply } from '@/features/ai/utils/localAssistant';
import type { AssistantContext } from '@/features/ai/utils/localAssistant';
import type { Category } from '@/db/types';

jest.mock('@/db/queries/spending', () => ({
  getExpenseByCategory: jest.fn(),
  getExpenseByMonth: jest.fn(),
  getTopMerchants: jest.fn(),
}));

jest.mock('@/db/queries/budgets', () => ({
  getBudgetRows: jest.fn(),
}));

jest.mock('@/db/queries/goals', () => ({
  getGoals: jest.fn(),
}));

jest.mock('@/lib/aiClient', () => ({
  isAiBackendAvailable: jest.fn(),
  sendChatMessage: jest.fn(),
}));

// TabBar pulls in native modules via expo-router / reanimated / svg; mock lightly for flag assertion.
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('expo-glass-effect', () => ({
  GlassView: () => null,
  isLiquidGlassAvailable: () => false,
}));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: () => null,
  Svg: () => null,
  Rect: () => null,
  Defs: () => null,
  LinearGradient: () => null,
  Stop: () => null,
}));
jest.mock('lucide-react-native', () => ({
  ChartColumn: () => null,
  House: () => null,
  ArrowLeftRight: () => null,
  LayoutGrid: () => null,
}));
jest.mock('react-native-reanimated', () => {
  const actual = {
    View: () => null,
    createAnimatedComponent: (c: unknown) => c,
    useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
    useAnimatedStyle: (fn: () => unknown) => fn(),
    withSpring: (v: unknown) => v,
    withSequence: (...args: unknown[]) => args[args.length - 1],
    interpolate: () => 0,
    interpolateColor: () => '#000000',
    Extrapolation: { CLAMP: 'clamp' },
  };
  return { __esModule: true, default: actual, ...actual };
});
jest.mock('@/utils/haptics', () => ({
  haptics: { tap: jest.fn(), press: jest.fn(), selection: jest.fn() },
}));
jest.mock('@/components/motion/useMotionAllowed', () => ({
  useMotionAllowed: () => false,
  usePressScale: () => ({ style: {}, onPressIn: () => {}, onPressOut: () => {} }),
}));

const sampleCategories: Category[] = [
  {
    id: 'cat-food',
    userId: 'u1',
    name: 'Food',
    type: 'expense',
    icon: 'utensils',
    color: '#2F6B45',
    isDefault: true,
    hidden: false,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    deletedAt: null,
    syncStatus: 'synced',
  },
  {
    id: 'cat-shop',
    userId: 'u1',
    name: 'Shopping',
    type: 'expense',
    icon: 'shopping-bag',
    color: '#1B3A28',
    isDefault: true,
    hidden: false,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    deletedAt: null,
    syncStatus: 'synced',
  },
  {
    id: 'cat-bills',
    userId: 'u1',
    name: 'Bills',
    type: 'expense',
    icon: 'receipt',
    color: '#5C8A6A',
    isDefault: true,
    hidden: false,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    deletedAt: null,
    syncStatus: 'synced',
  },
];

function makeContext(overrides?: Partial<AssistantContext>): AssistantContext {
  return {
    mode: 'assistant',
    summary: {
      totalBalance: 50000,
      monthlyIncome: 80000,
      monthlyExpense: 10000,
      safeToSpend: 42000,
    },
    accounts: [],
    categories: sampleCategories,
    cycleStartDay: 1,
    history: [],
    ...overrides,
  };
}

describe('localAssistant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (aiClient.isAiBackendAvailable as jest.Mock).mockReturnValue(false);
    (spendingQueries.getExpenseByCategory as jest.Mock).mockResolvedValue([]);
    (spendingQueries.getExpenseByMonth as jest.Mock).mockResolvedValue([]);
    (spendingQueries.getTopMerchants as jest.Mock).mockResolvedValue([]);
    (budgetQueries.getBudgetRows as jest.Mock).mockResolvedValue([]);
    (goalQueries.getGoals as jest.Mock).mockResolvedValue([]);
  });

  it('exposes SHOW_AI_TAB_BUTTON as true', () => {
    expect(SHOW_AI_TAB_BUTTON).toBe(true);
  });

  it('builds a spending breakdown card with exact totals, percentages, average comparison, and /insights action', async () => {
    (spendingQueries.getExpenseByCategory as jest.Mock).mockResolvedValue([
      { categoryId: 'cat-shop', total: 5000.5 },
      { categoryId: 'cat-food', total: 3000.25 },
      { categoryId: 'cat-bills', total: 1999.25 },
    ]);
    (spendingQueries.getExpenseByMonth as jest.Mock).mockResolvedValue([
      { month: '2026-09', total: 8000 },
      { month: '2026-10', total: 9000 },
      { month: '2026-11', total: 7000 },
    ]);

    const reply = await generateAssistantReply('Analyze my spending this month', makeContext());

    expect(reply.card).toBeDefined();
    expect(reply.card?.eyebrow).toBe("Here's what I found");
    expect(reply.card?.metricValue).toContain('10,000.00');
    expect(reply.card?.rows).toHaveLength(3);

    const pcts = (reply.card?.rows ?? []).map((r) =>
      Number((r.meta ?? '').replace(/[^0-9]/g, ''))
    );
    expect(pcts[0]).toBe(50);
    expect(pcts[1]).toBe(30);
    expect(pcts[2]).toBe(20);
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);

    // 3-month average is (8000 + 9000 + 7000) / 3 = 8000; current 10000 is 2000 higher
    expect(reply.card?.insight).toContain('2,000.00');
    expect(reply.card?.insight).toContain('Shopping');
    expect(reply.card?.action).toEqual({
      label: 'See where you spent it',
      route: '/insights',
    });
  });

  it('handles an empty spending cycle gracefully without NaN values', async () => {
    const reply = await generateAssistantReply('Analyze my spending this month', makeContext());

    expect(reply.card).toBeDefined();
    expect(reply.card?.metricValue).toContain('0.00');
    expect(reply.card?.insight).not.toContain('NaN');
    expect(reply.card?.action?.route).toBe('/transactions/new');
  });

  it('returns active budget progress rows when limits exist', async () => {
    (budgetQueries.getBudgetRows as jest.Mock).mockResolvedValue([
      {
        categoryId: 'cat-food',
        name: 'Food',
        icon: 'utensils',
        color: '#2F6B45',
        spent: 4500,
        limit: 4000,
      },
      {
        categoryId: 'cat-bills',
        name: 'Bills',
        icon: 'receipt',
        color: '#5C8A6A',
        spent: 1500,
        limit: 3000,
      },
    ]);

    const reply = await generateAssistantReply('Check my budget', makeContext());

    expect(reply.card?.eyebrow).toBe('Budget check');
    expect(reply.card?.rows).toHaveLength(2);
    expect(reply.card?.rows?.[0].tone).toBe('danger');
    expect(reply.card?.rows?.[0].progress).toBe(1);
    expect(reply.card?.rows?.[1].tone).toBe('positive');
    expect(reply.card?.rows?.[1].progress).toBe(0.5);
    expect(reply.card?.insight).toContain('over limit');
    expect(reply.card?.action?.route).toBe('/(tabs)/analytics?tab=budget');
  });

  it('returns starter budget recommendations when no limits are configured', async () => {
    (budgetQueries.getBudgetRows as jest.Mock).mockResolvedValue([]);
    (spendingQueries.getExpenseByCategory as jest.Mock).mockResolvedValue([
      { categoryId: 'cat-shop', total: 6000 },
      { categoryId: 'cat-food', total: 4000 },
    ]);

    const reply = await generateAssistantReply('Check my budget', makeContext());

    expect(reply.card?.eyebrow).toBe('Starter budget plan');
    expect(reply.card?.rows).toHaveLength(2);
    expect(reply.card?.rows?.[0].meta).toBe('· -10%');
    expect(reply.card?.action?.route).toBe('/(tabs)/analytics?tab=budget');
  });

  it('computes savings suggestions and net cashflow accurately', async () => {
    (spendingQueries.getExpenseByCategory as jest.Mock).mockResolvedValue([
      { categoryId: 'cat-shop', total: 6000 },
      { categoryId: 'cat-food', total: 4000 },
    ]);
    (goalQueries.getGoals as jest.Mock).mockResolvedValue([
      {
        id: 'g1',
        name: 'Emergency Fund',
        target: 100000,
        saved: 40000,
        targetDate: '2027-06-01',
        accountId: 'a1',
        createdAt: '2026-01-01T00:00:00',
        updatedAt: '2026-01-01T00:00:00',
        deletedAt: null,
      },
    ]);

    const reply = await generateAssistantReply('How can I save more?', makeContext());

    // 15% of 6000 = 900, 15% of 4000 = 600 -> total 1500
    expect(reply.card?.eyebrow).toBe('Savings opportunity');
    expect(reply.card?.metricValue).toContain('1,500.00');
    expect(reply.card?.insight).toContain('88%');
    expect(reply.card?.insight).toContain('70,000.00');
    expect(reply.card?.insight).toContain('1 active goal');
    expect(reply.card?.action?.route).toBe('/goals');
  });
});
