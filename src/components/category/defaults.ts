import { Theme } from '@/constants/theme';
import { matchCategoryIcon } from './matcher';

export interface CategoryConfig {
  id?: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
  keywords: string[];
}

/**
 * Standard default categories for Peryfi.
 * Every category is assigned an authentic vector icon from @/components/category
 * and a distinct, accessible, harmonious default color.
 */
export const DEFAULT_CATEGORY_CONFIGS: CategoryConfig[] = [
  // --- Expense Categories ---
  {
    name: 'Food & Dining',
    type: 'expense',
    icon: 'food',
    color: Theme.colors.chartOrange, // Vibrant Orange
    keywords: ['food', 'dining', 'restaurant', 'meal', 'cafe', 'eat', 'dinner', 'lunch', 'breakfast'],
  },
  {
    name: 'Groceries',
    type: 'expense',
    icon: 'groceries',
    color: Theme.colors.chartEmerald, // Emerald Green
    keywords: ['groceries', 'grocery', 'supermarket', 'market', 'vegetable', 'fruit', 'kirana', 'provisions'],
  },
  {
    name: 'Housing & Rent',
    type: 'expense',
    icon: 'home',
    color: Theme.colors.chartIndigo, // Indigo
    keywords: ['housing', 'rent', 'home', 'apartment', 'flat', 'property', 'mortgage'],
  },
  {
    name: 'Transportation',
    type: 'expense',
    icon: 'transport',
    color: Theme.colors.chartBlue, // Royal Blue
    keywords: ['transport', 'car', 'taxi', 'cab', 'transit', 'uber', 'lyft', 'bus', 'train', 'commute'],
  },
  {
    name: 'Fuel',
    type: 'expense',
    icon: 'fuel',
    color: Theme.colors.chartAmber, // Amber
    keywords: ['fuel', 'petrol', 'diesel', 'gas', 'gasoline', 'cng', 'shell'],
  },
  {
    name: 'Entertainment',
    type: 'expense',
    icon: 'entertainment',
    color: Theme.colors.chartPink, // Pink
    keywords: ['entertainment', 'movie', 'cinema', 'show', 'game', 'gaming', 'concert', 'fun'],
  },
  {
    name: 'Shopping',
    type: 'expense',
    icon: 'shopping',
    color: Theme.colors.chartPurple, // Purple
    keywords: ['shopping', 'clothes', 'fashion', 'mall', 'store', 'amazon', 'retail', 'shoes'],
  },
  {
    name: 'Utilities & Bills',
    type: 'expense',
    icon: 'electricity',
    color: Theme.colors.chartGold, // Gold / Amber
    keywords: ['utilities', 'bills', 'electricity', 'water', 'power', 'utility', 'energy'],
  },
  {
    name: 'Internet & Mobile',
    type: 'expense',
    icon: 'internet',
    color: Theme.colors.chartCyan, // Cyan
    keywords: ['internet', 'wifi', 'mobile', 'phone', 'recharge', 'broadband', 'cellular'],
  },
  {
    name: 'Healthcare',
    type: 'expense',
    icon: 'healthcare',
    color: Theme.colors.chartRed, // Red
    keywords: ['health', 'healthcare', 'doctor', 'clinic', 'hospital', 'checkup', 'medical'],
  },
  {
    name: 'Medicines',
    type: 'expense',
    icon: 'medicines',
    color: Theme.colors.chartRose, // Rose
    keywords: ['medicine', 'medicines', 'pharmacy', 'drugs', 'chemist', 'prescription'],
  },
  {
    name: 'Education',
    type: 'expense',
    icon: 'education',
    color: Theme.colors.chartSky, // Sky Blue
    keywords: ['education', 'school', 'college', 'tuition', 'course', 'books', 'fees', 'study'],
  },
  {
    name: 'Personal Care',
    type: 'expense',
    icon: 'personal-care',
    color: Theme.colors.chartTeal, // Teal
    keywords: ['personal care', 'salon', 'haircut', 'spa', 'beauty', 'grooming', 'cosmetics'],
  },
  {
    name: 'Fitness',
    type: 'expense',
    icon: 'fitness',
    color: Theme.colors.chartRoseDeep, // Deep Rose
    keywords: ['fitness', 'gym', 'workout', 'yoga', 'crossfit', 'sports'],
  },
  {
    name: 'Travel',
    type: 'expense',
    icon: 'travel',
    color: Theme.colors.chartSkyBright, // Sky Blue
    keywords: ['travel', 'flight', 'trip', 'vacation', 'hotel', 'airline', 'booking'],
  },
  {
    name: 'Subscriptions',
    type: 'expense',
    icon: 'subscriptions',
    color: Theme.colors.chartViolet, // Violet
    keywords: ['subscription', 'subscriptions', 'netflix', 'spotify', 'prime', 'youtube', 'apple', 'repeat'],
  },
  {
    name: 'Pets',
    type: 'expense',
    icon: 'pets',
    color: Theme.colors.chartAmberDeep, // Warm Amber
    keywords: ['pet', 'pets', 'dog', 'cat', 'vet', 'animal'],
  },
  {
    name: 'Insurance',
    type: 'expense',
    icon: 'insurance',
    color: Theme.colors.chartIndigoDeep, // Deep Indigo
    keywords: ['insurance', 'policy', 'premium', 'coverage', 'lic'],
  },
  {
    name: 'Taxes & EMI',
    type: 'expense',
    icon: 'emi',
    color: Theme.colors.textSubtle, // Slate
    keywords: ['tax', 'taxes', 'emi', 'loan', 'mortgage', 'interest payment'],
  },
  {
    name: 'Other Expense',
    type: 'expense',
    icon: 'circle-dot',
    color: Theme.colors.chartGray, // Cool Gray
    keywords: ['other', 'misc', 'general', 'miscellaneous'],
  },

  // --- Income Categories ---
  {
    name: 'Salary',
    type: 'income',
    icon: 'salary',
    color: Theme.colors.chartEmerald, // Emerald Green
    keywords: ['salary', 'paycheck', 'payroll', 'wages', 'compensation', 'stipend'],
  },
  {
    name: 'Freelance',
    type: 'income',
    icon: 'freelance',
    color: Theme.colors.chartBlue, // Blue
    keywords: ['freelance', 'contract', 'consulting', 'gig', 'client work'],
  },
  {
    name: 'Side Hustle',
    type: 'income',
    icon: 'side-hustle',
    color: Theme.colors.chartCyan, // Cyan
    keywords: ['side hustle', 'part time', 'extra income', 'side business', 'hustle'],
  },
  {
    name: 'Investments',
    type: 'income',
    icon: 'investments',
    color: Theme.colors.chartViolet, // Violet
    keywords: ['investment', 'investments', 'dividend', 'dividends', 'stocks', 'mutual fund', 'crypto', 'shares'],
  },
  {
    name: 'Passive',
    type: 'income',
    icon: 'investments',
    color: Theme.colors.chartViolet, // Violet
    keywords: ['passive', 'passive income', 'royalties'],
  },
  {
    name: 'Rental Income',
    type: 'income',
    icon: 'rent',
    color: Theme.colors.chartIndigo, // Indigo
    keywords: ['rental', 'tenant', 'lease', 'rent income', 'property income'],
  },
  {
    name: 'Bonus',
    type: 'income',
    icon: 'bonus',
    color: Theme.colors.chartAmber, // Amber
    keywords: ['bonus', 'incentive', 'reward', 'appraisal'],
  },
  {
    name: 'Gifts & Awards',
    type: 'income',
    icon: 'gift',
    color: Theme.colors.chartPink, // Pink
    keywords: ['gift', 'gifts', 'award', 'prize', 'present'],
  },
  {
    name: 'Interest',
    type: 'income',
    icon: 'interest',
    color: Theme.colors.chartTeal, // Teal
    keywords: ['interest', 'savings interest', 'fd', 'fixed deposit'],
  },
  {
    name: 'Refunds',
    type: 'income',
    icon: 'refunds',
    color: Theme.colors.chartGreen, // Green
    keywords: ['refund', 'refunds', 'reimbursement', 'cashback', 'return'],
  },
  {
    name: 'Other Income',
    type: 'income',
    icon: 'interest',
    color: Theme.colors.textSubtle, // Slate Gray
    keywords: ['other income', 'misc income'],
  },
];

/** Fast lookup helper to find matched category config by name */
export function findCategoryConfig(name?: string | null, type?: string | null): CategoryConfig | undefined {
  if (!name) return undefined;
  const clean = name.trim().toLowerCase();

  // 1. Exact name match
  const exact = DEFAULT_CATEGORY_CONFIGS.find(
    (c) => c.name.toLowerCase() === clean && (!type || c.type === type)
  );
  if (exact) return exact;

  // 2. Partial name match
  const partial = DEFAULT_CATEGORY_CONFIGS.find(
    (c) =>
      (!type || c.type === type) &&
      (c.name.toLowerCase().includes(clean) || clean.includes(c.name.toLowerCase()))
  );
  if (partial) return partial;

  // 3. Keyword match
  const keywordMatch = DEFAULT_CATEGORY_CONFIGS.find(
    (c) => (!type || c.type === type) && c.keywords.some((k) => clean.includes(k))
  );
  if (keywordMatch) return keywordMatch;

  // 4. Try without type restriction
  return DEFAULT_CATEGORY_CONFIGS.find(
    (c) => c.name.toLowerCase() === clean || c.keywords.some((k) => clean.includes(k))
  );
}

/** Resolves default color for a category by name and type */
export function getDefaultCategoryColor(name?: string | null, type?: string | null): string {
  const found = findCategoryConfig(name, type);
  if (found) return found.color;
  return type === 'income' ? Theme.colors.chartEmerald : Theme.colors.chartOrange;
}

/** Resolves default icon ID from @/components/category for a category by name and type */
export function getDefaultCategoryIcon(name?: string | null, type?: string | null): string {
  const found = findCategoryConfig(name, type);
  if (found) return found.icon;
  return matchCategoryIcon(name, (type === 'income' ? 'income' : 'expense'));
}

/** Resolves icon ID for accounts */
export function getAccountIconName(accountName?: string | null): string {
  if (!accountName) return 'wallet';
  const clean = accountName.trim().toLowerCase();
  if (clean.includes('cash')) return 'cash';
  if (clean.includes('bank') || clean.includes('checking') || clean.includes('current')) return 'bank';
  if (clean.includes('card') || clean.includes('credit') || clean.includes('debit')) return 'credit-card';
  if (clean.includes('paypal')) return 'paypal';
  if (
    clean.includes('saving') ||
    clean.includes('piggy') ||
    clean.includes('emergency') ||
    clean.includes('fund') ||
    clean.includes('vacation')
  ) {
    return 'piggy-bank';
  }
  return 'wallet';
}

/** Resolves authentic color for accounts */
export function getAccountColor(accountName?: string | null): string {
  if (!accountName) return Theme.colors.chartEmerald;
  const clean = accountName.trim().toLowerCase();
  if (clean.includes('cash')) return Theme.colors.chartEmerald;
  if (clean.includes('bank') || clean.includes('checking') || clean.includes('current')) return Theme.colors.chartBlue;
  if (clean.includes('card') || clean.includes('credit') || clean.includes('debit')) return Theme.colors.chartIndigo;
  if (clean.includes('paypal')) return Theme.colors.brandPayPalBlue;
  if (clean.includes('emergency') || clean.includes('fund')) return Theme.colors.chartAmber;
  if (clean.includes('vacation') || clean.includes('travel') || clean.includes('holiday')) return Theme.colors.chartSky;
  if (clean.includes('saving') || clean.includes('piggy')) return Theme.colors.chartPink;
  return Theme.colors.chartTeal;
}
