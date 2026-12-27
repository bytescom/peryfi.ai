import { Theme } from '@/constants/theme';
import type { AccountType } from '../db/types';

export const CATEGORY_COLORS = [
  Theme.colors.chartOrange,
  Theme.colors.chartEmerald,
  Theme.colors.chartIndigo,
  Theme.colors.chartBlue,
  Theme.colors.chartPink,
  Theme.colors.chartPurple,
  Theme.colors.chartGold,
  Theme.colors.chartRed,
  Theme.colors.chartCyan,
  Theme.colors.chartTeal,
  Theme.colors.accent,
  Theme.colors.chartViolet,
];

export const CATEGORY_ICONS = [
  'food',
  'groceries',
  'shopping',
  'transport',
  'fuel',
  'home',
  'rent',
  'electricity',
  'internet',
  'mobile',
  'healthcare',
  'medicines',
  'education',
  'entertainment',
  'travel',
  'subscriptions',
  'insurance',
  'personal-care',
  'fitness',
  'pets',
  'gift',
  'taxes',
  'emi',
  'salary',
  'freelance',
  'business',
  'investments',
  'interest',
  'wallet',
  // Legacy aliases retained for backwards compatibility
  'utensils',
  'shopping-cart',
  'car',
  'film',
  'shopping-bag',
  'zap',
  'heart-pulse',
  'graduation-cap',
  'sparkles',
  'briefcase',
  'laptop',
  'trending-up',
  'coins',
];

export const ACCOUNT_ICONS = ['wallet', 'landmark', 'credit-card', 'piggy-bank'];

export const ACCOUNT_TYPES: { id: AccountType; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'bank', label: 'Bank' },
  { id: 'savings', label: 'Savings' },
  { id: 'credit_card', label: 'Card' },
];
