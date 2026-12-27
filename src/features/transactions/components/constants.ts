import { DEFAULT_CATEGORY_CONFIGS } from '@/components/category';
import { Theme } from '@/constants/theme';

export interface DefaultCategoryItem {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: 'expense' | 'income';
}

export const DEFAULT_EXPENSE_CATEGORIES: DefaultCategoryItem[] = DEFAULT_CATEGORY_CONFIGS
  .filter((c) => c.type === 'expense')
  .map((c) => ({
    id: `cat-${c.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
    name: c.name,
    icon: c.icon,
    color: c.color,
    type: 'expense',
  }));

export const DEFAULT_INCOME_CATEGORIES: DefaultCategoryItem[] = DEFAULT_CATEGORY_CONFIGS
  .filter((c) => c.type === 'income')
  .map((c) => ({
    id: `cat-${c.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
    name: c.name,
    icon: c.icon,
    color: c.color,
    type: 'income',
  }));

// Quick presets with icons and colors
export const QUICK_EXPENSE_ITEMS = [
  { name: 'Groceries', icon: 'groceries', color: Theme.colors.chartEmerald },
  { name: 'Food & Dining', icon: 'food', color: Theme.colors.chartOrange },
  { name: 'Housing & Rent', icon: 'home', color: Theme.colors.chartIndigo },
  { name: 'Transportation', icon: 'transport', color: Theme.colors.chartBlue },
  { name: 'Fuel', icon: 'fuel', color: Theme.colors.chartAmber },
  { name: 'Entertainment', icon: 'entertainment', color: Theme.colors.chartPink },
  { name: 'Shopping', icon: 'shopping', color: Theme.colors.chartPurple },
  { name: 'Utilities & Bills', icon: 'electricity', color: Theme.colors.chartGold },
  { name: 'Subscriptions', icon: 'subscriptions', color: Theme.colors.chartViolet },
];

export const QUICK_INCOME_ITEMS = [
  { name: 'Salary', icon: 'salary', color: Theme.colors.chartEmerald },
  { name: 'Freelance', icon: 'freelance', color: Theme.colors.chartBlue },
  { name: 'Side Hustle', icon: 'side-hustle', color: Theme.colors.chartCyan },
  { name: 'Investments', icon: 'investments', color: Theme.colors.chartViolet },
  { name: 'Bonus', icon: 'bonus', color: Theme.colors.chartAmber },
  { name: 'Gifts & Awards', icon: 'gift', color: Theme.colors.chartPink },
  { name: 'Rental Income', icon: 'rent', color: Theme.colors.chartIndigo },
];

export const TRANSFER_CHIPS = [
  { name: 'Internal Transfer', icon: 'transfer' },
  { name: 'ATM Cash', icon: 'cash' },
  { name: 'Card Payment', icon: 'credit-card' },
  { name: 'Savings', icon: 'piggy-bank' },
];
