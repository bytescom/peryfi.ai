export interface CurrencyOption {
  code: string;
  name: string;
  country: string;
  symbol: string;
  locale: string;
}

/** Indian rupee first, then nine widely used currencies. */
export const CURRENCIES: CurrencyOption[] = [
  { code: 'INR', name: 'Indian Rupee', country: 'India', symbol: '₹', locale: 'en-IN' },
  { code: 'USD', name: 'US Dollar', country: 'United States', symbol: '$', locale: 'en-US' },
  { code: 'EUR', name: 'Euro', country: 'Euro area', symbol: '€', locale: 'de-DE' },
  { code: 'GBP', name: 'British Pound', country: 'United Kingdom', symbol: '£', locale: 'en-GB' },
  { code: 'JPY', name: 'Japanese Yen', country: 'Japan', symbol: '¥', locale: 'ja-JP' },
  { code: 'CNY', name: 'Chinese Yuan', country: 'China', symbol: '¥', locale: 'zh-CN' },
  { code: 'AUD', name: 'Australian Dollar', country: 'Australia', symbol: 'A$', locale: 'en-AU' },
  { code: 'CAD', name: 'Canadian Dollar', country: 'Canada', symbol: 'C$', locale: 'en-CA' },
  { code: 'AED', name: 'UAE Dirham', country: 'United Arab Emirates', symbol: 'د.إ', locale: 'ar-AE' },
  { code: 'SGD', name: 'Singapore Dollar', country: 'Singapore', symbol: 'S$', locale: 'en-SG' },
];

export const DEFAULT_CURRENCY = CURRENCIES[0];

export function findCurrency(code: string | null | undefined): CurrencyOption {
  return CURRENCIES.find((item) => item.code === code) ?? DEFAULT_CURRENCY;
}
