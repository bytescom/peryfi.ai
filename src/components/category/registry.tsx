import { Theme } from '@/constants/theme';
import React from 'react';
import { CircleDot } from 'lucide-react-native';
import type { IconDefinition, IconProps } from './types';
import {
  UtensilsIcon,
  GroceriesIcon,
  ShoppingBagIcon,
  CarIcon,
  BusIcon,
  TrainIcon,
  FuelIcon,
  HomeIcon,
  RentKeyIcon,
  ElectricityIcon,
  WaterIcon,
  InternetIcon,
  MobileIcon,
  HealthcareIcon,
  MedicinesIcon,
  EducationIcon,
  BooksIcon,
  EntertainmentIcon,
  GamingIcon,
  TravelPlaneIcon,
  HotelIcon,
  SubscriptionsRepeatIcon,
  InsuranceShieldIcon,
  PersonalCareIcon,
  FitnessGymIcon,
  PetsIcon,
  GiftIcon,
  TaxesIcon,
  EmiIcon,
  CoffeeIcon,
  FastFoodIcon,
  MaintenanceWrenchIcon,
  BabyIcon,
  OtherExpenseIcon,
} from './categories/expenses';
import {
  SalaryIcon,
  FreelanceIcon,
  BusinessIcon,
  InvestmentsIcon,
  InterestIcon,
  RentalIncomeIcon,
  RefundsIcon,
  BonusAwardIcon,
  SideHustleIcon,
  OtherIncomeIcon,
} from './categories/income';
import {
  LandmarkBankIcon,
  PiggyBankIcon,
  CreditCardIcon,
  WalletIcon,
  CashBanknoteIcon,
  TransferIcon,
  ReceiptBillIcon,
  VaultIcon,
  CryptoIcon,
} from './categories/finance';
import {
  AmazonIcon,
  UberIcon,
  SwiggyIcon,
  ZomatoIcon,
  NetflixIcon,
  SpotifyIcon,
  YouTubeIcon,
  AppleIcon,
  GoogleIcon,
  StarbucksIcon,
  AdobeIcon,
  BlinkitIcon,
  InstamartIcon,
  DMartIcon,
  WalmartIcon,
  AirbnbIcon,
  PayPalIcon,
  GPayIcon,
  PhonePeIcon,
  PaytmIcon,
  ShellIcon,
} from './merchants/brands';

/** Fallback circle-dot icon ensuring no category or transaction is ever blank */
export const DefaultFallbackIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.iconFallback, style }) => (
  <CircleDot size={size} color={color} strokeWidth={2} style={style} />
);

export const EXPENSE_ICON_DEFINITIONS: IconDefinition[] = [
  { id: 'food', name: 'Food & Dining', group: 'expense', keywords: ['food', 'dining', 'restaurant', 'meal', 'lunch', 'dinner', 'breakfast', 'eat', 'dine'], component: UtensilsIcon },
  { id: 'groceries', name: 'Groceries', group: 'expense', keywords: ['groceries', 'supermarket', 'market', 'vegetables', 'fruits', 'provisions', 'kirana'], component: GroceriesIcon },
  { id: 'shopping', name: 'Shopping', group: 'expense', keywords: ['shopping', 'clothes', 'fashion', 'mall', 'store', 'retail', 'apparel', 'shoes'], component: ShoppingBagIcon },
  { id: 'transport', name: 'Transport & Cab', group: 'expense', keywords: ['transport', 'car', 'automobile', 'vehicle', 'drive', 'taxi', 'cab', 'ride', 'auto'], component: CarIcon },
  { id: 'bus', name: 'Bus & Transit', group: 'expense', keywords: ['bus', 'transit', 'commute', 'public transport', 'shuttle'], component: BusIcon },
  { id: 'train', name: 'Train & Metro', group: 'expense', keywords: ['train', 'metro', 'railway', 'subway', 'tube', 'irctc'], component: TrainIcon },
  { id: 'fuel', name: 'Fuel & Petrol', group: 'expense', keywords: ['fuel', 'petrol', 'diesel', 'gas', 'gas station', 'cng'], component: FuelIcon },
  { id: 'home', name: 'Home & Housing', group: 'expense', keywords: ['home', 'house', 'housing', 'mortgage', 'property', 'flat'], component: HomeIcon },
  { id: 'rent', name: 'Rent & Lease', group: 'expense', keywords: ['rent', 'lease', 'tenant', 'landlord', 'flat rent', 'apartment'], component: RentKeyIcon },
  { id: 'electricity', name: 'Electricity Bill', group: 'expense', keywords: ['electricity', 'power', 'utility', 'electric', 'bill', 'zap', 'energy', 'bescom', 'tneb'], component: ElectricityIcon },
  { id: 'water', name: 'Water & Utilities', group: 'expense', keywords: ['water', 'water bill', 'plumbing', 'aquaguard', 'utility'], component: WaterIcon },
  { id: 'internet', name: 'Internet & WiFi', group: 'expense', keywords: ['internet', 'wifi', 'broadband', 'fiber', 'network', 'airtel broadband', 'jiofiber'], component: InternetIcon },
  { id: 'mobile', name: 'Mobile Recharge', group: 'expense', keywords: ['mobile', 'phone', 'recharge', 'cellular', 'telecom', 'cellphone', 'prepaid', 'postpaid'], component: MobileIcon },
  { id: 'healthcare', name: 'Healthcare & Doctor', group: 'expense', keywords: ['healthcare', 'health', 'doctor', 'hospital', 'medical', 'clinic', 'dentist', 'consultation'], component: HealthcareIcon },
  { id: 'medicines', name: 'Medicines & Pharmacy', group: 'expense', keywords: ['medicines', 'pharmacy', 'drugs', 'chemist', 'pills', 'meds', 'tablet'], component: MedicinesIcon },
  { id: 'education', name: 'Education & Tuition', group: 'expense', keywords: ['education', 'school', 'college', 'tuition', 'course', 'university', 'classes', 'fee'], component: EducationIcon },
  { id: 'books', name: 'Books & Stationery', group: 'expense', keywords: ['books', 'bookstore', 'learning', 'reading', 'stationery', 'pens', 'library'], component: BooksIcon },
  { id: 'entertainment', name: 'Entertainment & Movies', group: 'expense', keywords: ['entertainment', 'movies', 'cinema', 'theatre', 'show', 'film', 'pvr', 'inox', 'movie ticket'], component: EntertainmentIcon },
  { id: 'gaming', name: 'Gaming', group: 'expense', keywords: ['gaming', 'games', 'playstation', 'xbox', 'steam', 'nintendo', 'game pass'], component: GamingIcon },
  { id: 'travel', name: 'Travel & Flights', group: 'expense', keywords: ['travel', 'flight', 'flight ticket', 'airline', 'vacation', 'trip', 'holiday', 'airfare'], component: TravelPlaneIcon },
  { id: 'hotel', name: 'Hotel & Stays', group: 'expense', keywords: ['hotel', 'stay', 'resort', 'lodging', 'room', 'hostel'], component: HotelIcon },
  { id: 'subscriptions', name: 'Subscriptions', group: 'expense', keywords: ['subscriptions', 'recurring', 'membership', 'renewal', 'saas', 'monthly'], component: SubscriptionsRepeatIcon },
  { id: 'insurance', name: 'Insurance & LIC', group: 'expense', keywords: ['insurance', 'policy', 'lic', 'health insurance', 'life insurance', 'coverage', 'term'], component: InsuranceShieldIcon },
  { id: 'personal-care', name: 'Personal Care & Salon', group: 'expense', keywords: ['personal care', 'salon', 'barber', 'cosmetics', 'grooming', 'beauty', 'spa', 'haircut'], component: PersonalCareIcon },
  { id: 'fitness', name: 'Fitness & Gym', group: 'expense', keywords: ['fitness', 'gym', 'workout', 'sports', 'yoga', 'training', 'fit', 'crossfit'], component: FitnessGymIcon },
  { id: 'pets', name: 'Pets & Pet Care', group: 'expense', keywords: ['pets', 'dog', 'cat', 'veterinary', 'pet food', 'vet', 'puppy'], component: PetsIcon },
  { id: 'gift', name: 'Gifts & Celebrations', group: 'expense', keywords: ['gifts', 'gift', 'present', 'birthday', 'anniversary', 'wedding', 'celebration'], component: GiftIcon },
  { id: 'taxes', name: 'Taxes & Levies', group: 'expense', keywords: ['taxes', 'tax', 'gst', 'income tax', 'tds', 'duty', 'property tax', 'cess'], component: TaxesIcon },
  { id: 'emi', name: 'EMI & Loans', group: 'expense', keywords: ['emi', 'loan', 'installment', 'debt', 'mortgage payment', 'borrowing', 'personal loan', 'car loan'], component: EmiIcon },
  { id: 'coffee', name: 'Coffee & Cafes', group: 'expense', keywords: ['coffee', 'cafe', 'tea', 'beverage', 'chai', 'espresso', 'cappuccino'], component: CoffeeIcon },
  { id: 'fast-food', name: 'Fast Food & Snacks', group: 'expense', keywords: ['fast food', 'burger', 'pizza', 'snacks', 'sandwich', 'kfc', 'mcdonalds'], component: FastFoodIcon },
  { id: 'maintenance', name: 'Repairs & Maintenance', group: 'expense', keywords: ['maintenance', 'repair', 'service', 'mechanic', 'fix', 'hardware'], component: MaintenanceWrenchIcon },
  { id: 'baby', name: 'Baby & Kids', group: 'expense', keywords: ['baby', 'child', 'infant', 'diaper', 'parenting', 'kids', 'toys'], component: BabyIcon },
  { id: 'other-expense', name: 'Other Expense', keywords: ['other', 'general', 'miscellaneous', 'sparkles', 'misc'], group: 'expense', component: OtherExpenseIcon },
];

export const INCOME_ICON_DEFINITIONS: IconDefinition[] = [
  { id: 'salary', name: 'Salary', group: 'income', keywords: ['salary', 'paycheck', 'payroll', 'wages', 'employment', 'job', 'monthly salary'], component: SalaryIcon },
  { id: 'freelance', name: 'Freelance & Contract', group: 'income', keywords: ['freelance', 'client', 'gig', 'contract', 'consulting', 'upwork', 'fiverr'], component: FreelanceIcon },
  { id: 'business', name: 'Business Income', group: 'income', keywords: ['business', 'company', 'startup', 'sales', 'revenue', 'trade', 'commerce'], component: BusinessIcon },
  { id: 'investments', name: 'Investments & Returns', group: 'income', keywords: ['investments', 'stocks', 'equity', 'shares', 'mutual funds', 'trading', 'portfolio', 'capital gains'], component: InvestmentsIcon },
  { id: 'interest', name: 'Interest & Dividends', group: 'income', keywords: ['interest', 'dividend', 'fd', 'fixed deposit', 'yield', 'savings interest', 'rd'], component: InterestIcon },
  { id: 'rental-income', name: 'Rental Income', group: 'income', keywords: ['rental', 'rent received', 'tenant payment', 'lease income'], component: RentalIncomeIcon },
  { id: 'refunds', name: 'Refunds & Cashbacks', group: 'income', keywords: ['refunds', 'refund', 'reimbursement', 'cashback', 'return', 'reversal'], component: RefundsIcon },
  { id: 'bonus', name: 'Bonuses & Awards', group: 'income', keywords: ['bonus', 'award', 'incentive', 'appreciation', 'performance bonus'], component: BonusAwardIcon },
  { id: 'side-hustle', name: 'Side Hustle', group: 'income', keywords: ['side hustle', 'extra income', 'part-time', 'moonlighting', 'passion project'], component: SideHustleIcon },
  { id: 'other-income', name: 'Other Income', group: 'income', keywords: ['other income', 'deposit', 'miscellaneous income', 'windfall'], component: OtherIncomeIcon },
];

export const FINANCE_ICON_DEFINITIONS: IconDefinition[] = [
  { id: 'bank', name: 'Bank Account', group: 'finance', keywords: ['bank', 'bank account', 'checking', 'savings account', 'institution', 'hdfc', 'sbi', 'icici', 'axis'], component: LandmarkBankIcon },
  { id: 'piggy-bank', name: 'Savings Fund', group: 'finance', keywords: ['savings', 'piggy bank', 'emergency fund', 'deposit', 'target'], component: PiggyBankIcon },
  { id: 'credit-card', name: 'Credit Card', group: 'finance', keywords: ['credit card', 'card', 'visa', 'mastercard', 'amex', 'debit card', 'rupay'], component: CreditCardIcon },
  { id: 'wallet', name: 'Cash Wallet', group: 'finance', keywords: ['wallet', 'purse', 'pocket', 'cash in hand'], component: WalletIcon },
  { id: 'cash', name: 'Cash & ATM', group: 'finance', keywords: ['cash', 'money', 'notes', 'currency', 'atm', 'withdrawal'], component: CashBanknoteIcon },
  { id: 'transfer', name: 'Account Transfer', group: 'finance', keywords: ['transfer', 'remittance', 'send', 'receive', 'wire', 'neft', 'rtgs', 'imps'], component: TransferIcon },
  { id: 'receipt', name: 'Bills & Invoices', group: 'finance', keywords: ['receipt', 'bill', 'invoice', 'statement', 'voucher'], component: ReceiptBillIcon },
  { id: 'vault', name: 'Vault & Locker', group: 'finance', keywords: ['vault', 'locker', 'gold', 'safe', 'sovereign'], component: VaultIcon },
  { id: 'crypto', name: 'Crypto & Assets', group: 'finance', keywords: ['crypto', 'bitcoin', 'ethereum', 'web3', 'blockchain', 'tokens'], component: CryptoIcon },
];

export const MERCHANT_ICON_DEFINITIONS: IconDefinition[] = [
  { id: 'amazon', name: 'Amazon', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandAmazon, keywords: ['amazon', 'prime', 'aws', 'amazon pay', 'amazon fresh'], component: AmazonIcon },
  { id: 'uber', name: 'Uber', group: 'merchant', isBrand: true, brandColor: Theme.colors.black, keywords: ['uber', 'uber eats', 'uber auto', 'uber cab'], component: UberIcon },
  { id: 'swiggy', name: 'Swiggy', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandSwiggy, keywords: ['swiggy', 'swiggy instamart', 'dineout', 'swiggy gourmet'], component: SwiggyIcon },
  { id: 'zomato', name: 'Zomato', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandZomato, keywords: ['zomato', 'blinkit zomato', 'zomato gold', 'district'], component: ZomatoIcon },
  { id: 'netflix', name: 'Netflix', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandNetflix, keywords: ['netflix', 'streaming', 'shows', 'movies'], component: NetflixIcon },
  { id: 'spotify', name: 'Spotify', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandSpotify, keywords: ['spotify', 'music', 'podcasts', 'spotify premium'], component: SpotifyIcon },
  { id: 'youtube', name: 'YouTube', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandRed, keywords: ['youtube', 'yt music', 'yt premium', 'google youtube'], component: YouTubeIcon },
  { id: 'apple', name: 'Apple', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandApple, keywords: ['apple', 'app store', 'icloud', 'itunes', 'macbook', 'iphone'], component: AppleIcon },
  { id: 'google', name: 'Google', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandGoogleBlue, keywords: ['google', 'play store', 'google one', 'drive', 'workspace'], component: GoogleIcon },
  { id: 'starbucks', name: 'Starbucks', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandStarbucks, keywords: ['starbucks', 'coffee', 'starbucks card'], component: StarbucksIcon },
  { id: 'adobe', name: 'Adobe', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandRed, keywords: ['adobe', 'creative cloud', 'photoshop', 'illustrator'], component: AdobeIcon },
  { id: 'blinkit', name: 'Blinkit', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandBlinkit, keywords: ['blinkit', 'grofers', 'quick delivery', 'quick commerce'], component: BlinkitIcon },
  { id: 'instamart', name: 'Instamart', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandSwiggy, keywords: ['instamart', 'swiggy instamart'], component: InstamartIcon },
  { id: 'dmart', name: 'DMart', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandDMart, keywords: ['dmart', 'dmart ready', 'avenue supermarts'], component: DMartIcon },
  { id: 'walmart', name: 'Walmart', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandWalmart, keywords: ['walmart', 'supercenter'], component: WalmartIcon },
  { id: 'airbnb', name: 'Airbnb', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandAirbnb, keywords: ['airbnb', 'home stay', 'vacation rental'], component: AirbnbIcon },
  { id: 'paypal', name: 'PayPal', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandPayPal, keywords: ['paypal', 'paypal transfer'], component: PayPalIcon },
  { id: 'gpay', name: 'Google Pay', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandGoogleBlue, keywords: ['gpay', 'google pay', 'g-pay', 'upi gpay'], component: GPayIcon },
  { id: 'phonepe', name: 'PhonePe', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandPhonePe, keywords: ['phonepe', 'phone pe', 'upi phonepe'], component: PhonePeIcon },
  { id: 'paytm', name: 'Paytm', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandPaytm, keywords: ['paytm', 'paytm wallet', 'one97'], component: PaytmIcon },
  { id: 'shell', name: 'Shell', group: 'merchant', isBrand: true, brandColor: Theme.colors.brandShell, keywords: ['shell', 'shell petrol', 'shell station'], component: ShellIcon },
];

export const ALL_ICON_DEFINITIONS: IconDefinition[] = [
  ...EXPENSE_ICON_DEFINITIONS,
  ...INCOME_ICON_DEFINITIONS,
  ...FINANCE_ICON_DEFINITIONS,
  ...MERCHANT_ICON_DEFINITIONS,
];

/** Fast map of canonical ID -> IconDefinition */
export const ICON_MAP: Record<string, IconDefinition> = ALL_ICON_DEFINITIONS.reduce((acc, def) => {
  acc[def.id] = def;
  return acc;
}, {} as Record<string, IconDefinition>);

/** Legacy aliases from earlier releases mapped safely to modern icon IDs */
export const LEGACY_ICON_ALIASES: Record<string, string> = {
  utensils: 'food',
  'shopping-cart': 'groceries',
  cart: 'groceries',
  home: 'home',
  car: 'transport',
  bus: 'bus',
  train: 'train',
  film: 'entertainment',
  clapperboard: 'entertainment',
  'shopping-bag': 'shopping',
  bag: 'shopping',
  zap: 'electricity',
  'heart-pulse': 'healthcare',
  'graduation-cap': 'education',
  sparkles: 'other-expense',
  briefcase: 'salary',
  laptop: 'freelance',
  'trending-up': 'investments',
  gift: 'gift',
  coins: 'interest',
  wallet: 'wallet',
  landmark: 'bank',
  'credit-card': 'credit-card',
  savings: 'piggy-bank',
  'piggy-bank': 'piggy-bank',
  receipt: 'receipt',
  transfer: 'transfer',
  'arrow-right-left': 'transfer',
  'circle-dot': 'default',
  'dollar-sign': 'salary',
  cash: 'cash',
  bank: 'bank',
  card: 'credit-card',
};

/** Resolves an icon name (including legacy names) to its canonical IconDefinition */
export function resolveIconDefinition(iconId?: string | null): IconDefinition | null {
  if (!iconId) return null;
  const normalized = iconId.trim().toLowerCase();
  if (ICON_MAP[normalized]) {
    return ICON_MAP[normalized];
  }
  const mapped = LEGACY_ICON_ALIASES[normalized];
  if (mapped && ICON_MAP[mapped]) {
    return ICON_MAP[mapped];
  }
  return null;
}
