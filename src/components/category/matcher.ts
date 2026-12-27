/**
 * Smart automatic icon assignment engine for Peryfi.
 * Analyzes category names, merchant titles, and transaction details to infer
 * the most accurate icon ID without manual user intervention.
 */

interface MatchRule {
  iconId: string;
  patterns: RegExp[];
  preferredType?: 'expense' | 'income' | 'finance';
}

const BRAND_RULES: { id: string; patterns: RegExp[] }[] = [
  { id: 'amazon', patterns: [/\bamazon\b/i, /\bprime\b/i, /\baws\b/i] },
  { id: 'uber', patterns: [/\buber\b/i, /\bubereats\b/i] },
  { id: 'swiggy', patterns: [/\bswiggy\b/i, /\bdineout\b/i] },
  { id: 'zomato', patterns: [/\bzomato\b/i, /\bdistrict\b/i] },
  { id: 'netflix', patterns: [/\bnetflix\b/i] },
  { id: 'spotify', patterns: [/\bspotify\b/i] },
  { id: 'youtube', patterns: [/\byoutube\b/i, /\byt\s*music\b/i, /\byt\s*premium\b/i] },
  { id: 'apple', patterns: [/\bapple\b/i, /\bapp\s*store\b/i, /\bicloud\b/i, /\bitunes\b/i] },
  { id: 'google', patterns: [/\bgoogle\b/i, /\bgoogle\s*one\b/i, /\bplay\s*store\b/i] },
  { id: 'starbucks', patterns: [/\bstarbucks\b/i] },
  { id: 'adobe', patterns: [/\badobe\b/i, /\bphotoshop\b/i, /\bcreative\s*cloud\b/i] },
  { id: 'blinkit', patterns: [/\bblinkit\b/i, /\bgrofers\b/i] },
  { id: 'instamart', patterns: [/\binstamart\b/i] },
  { id: 'dmart', patterns: [/\bdmart\b/i, /\bd-mart\b/i] },
  { id: 'walmart', patterns: [/\bwalmart\b/i] },
  { id: 'airbnb', patterns: [/\bairbnb\b/i] },
  { id: 'paypal', patterns: [/\bpaypal\b/i] },
  { id: 'gpay', patterns: [/\bgpay\b/i, /\bgoogle\s*pay\b/i, /\bg-pay\b/i] },
  { id: 'phonepe', patterns: [/\bphonepe\b/i, /\bphone\s*pe\b/i] },
  { id: 'paytm', patterns: [/\bpaytm\b/i] },
  { id: 'shell', patterns: [/\bshell\b/i] },
];

const CATEGORY_RULES: MatchRule[] = [
  // Expenses
  {
    iconId: 'groceries',
    patterns: [/\bgroc/i, /\bsupermarket\b/i, /\bmarket\b/i, /\bveggie/i, /\bvegetable/i, /\bfruit/i, /\bkirana\b/i, /\bprovisions\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'food',
    patterns: [/\bfood\b/i, /\bdining\b/i, /\brestaurant\b/i, /\bmeal\b/i, /\blunch\b/i, /\bdinner\b/i, /\bbreakfast\b/i, /\beat/i, /\bcafe\b/i, /\bbakery\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'coffee',
    patterns: [/\bcoffee\b/i, /\btea\b/i, /\bchai\b/i, /\bespresso\b/i, /\bbrew\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'fast-food',
    patterns: [/\bfast\s*food\b/i, /\bburger\b/i, /\bpizza\b/i, /\bsnack/i, /\bmcdonald/i, /\bkfc\b/i, /\bdomino/i],
    preferredType: 'expense',
  },
  {
    iconId: 'fuel',
    patterns: [/\bfuel\b/i, /\bpetrol\b/i, /\bdiesel\b/i, /\bgas\s*station\b/i, /\bcng\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'transport',
    patterns: [/\btransport/i, /\bcar\b/i, /\bcab\b/i, /\btaxi\b/i, /\brtc\b/i, /\bauto\b/i, /\brating\b/i, /\bcommute\b/i, /\btoll\b/i, /\bparking\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'bus',
    patterns: [/\bbus\b/i, /\bshuttle\b/i, /\btransit\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'train',
    patterns: [/\btrain\b/i, /\bmetro\b/i, /\brail/i, /\bsubway\b/i, /\birctc\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'electricity',
    patterns: [/\belectric/i, /\bpower\b/i, /\benergy\b/i, /\belectricity\b/i, /\bcurrent\b/i, /\bbescom\b/i, /\btneb\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'water',
    patterns: [/\bwater\b/i, /\bplumbing\b/i, /\baquaguard\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'internet',
    patterns: [/\binternet\b/i, /\bwifi\b/i, /\bbroadband\b/i, /\bfiber\b/i, /\bisp\b/i, /\bairtel\s*fiber\b/i, /\bjio\s*fiber\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'mobile',
    patterns: [/\bmobile\b/i, /\bphone\b/i, /\brecharge\b/i, /\bcellular\b/i, /\btelecom\b/i, /\bprepaid\b/i, /\bpostpaid\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'rent',
    patterns: [/\brent\b/i, /\blease\b/i, /\btenant\b/i, /\blandlord\b/i, /\bflat\s*rent\b/i, /\bhouse\s*rent\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'home',
    patterns: [/\bhome\b/i, /\bhouse\b/i, /\bhousing\b/i, /\bapartment\b/i, /\bfurniture\b/i, /\bdecor\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'medicines',
    patterns: [/\bmedicin/i, /\bpharmacy\b/i, /\bdrug/i, /\bchemist\b/i, /\bpill/i, /\btablet/i, /\bmeds\b/i, /\b1mg\b/i, /\bapollo\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'healthcare',
    patterns: [/\bhealth/i, /\bdoctor\b/i, /\bhospital\b/i, /\bmedical\b/i, /\bclinic\b/i, /\bdentist\b/i, /\bcheckup\b/i, /\blab\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'fitness',
    patterns: [/\bfitness\b/i, /\bgym\b/i, /\bworkout\b/i, /\bsport/i, /\byoga\b/i, /\btraining\b/i, /\bfit\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'education',
    patterns: [/\beducation\b/i, /\bschool\b/i, /\bcollege\b/i, /\btuition\b/i, /\bcourse\b/i, /\buniversity\b/i, /\bclass/i, /\bacademy\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'books',
    patterns: [/\bbook/i, /\bstationery\b/i, /\breading\b/i, /\blibrary\b/i, /\bpen/i],
    preferredType: 'expense',
  },
  {
    iconId: 'entertainment',
    patterns: [/\bentertain/i, /\bmovie/i, /\bcinema\b/i, /\btheatre\b/i, /\bfilm\b/i, /\bpvr\b/i, /\binox\b/i, /\bconcert\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'gaming',
    patterns: [/\bgam/i, /\bplaystation\b/i, /\bxbox\b/i, /\bsteam\b/i, /\bnintendo\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'travel',
    patterns: [/\btravel\b/i, /\bflight\b/i, /\bairline\b/i, /\bvacation\b/i, /\btrip\b/i, /\bholiday\b/i, /\btour\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'hotel',
    patterns: [/\bhotel\b/i, /\bresort\b/i, /\bstay\b/i, /\blodg/i, /\bhostel\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'shopping',
    patterns: [/\bshopping\b/i, /\bclothe/i, /\bfashion\b/i, /\bmall\b/i, /\bstore\b/i, /\bapparel\b/i, /\bshoe/i, /\boutfit\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'subscriptions',
    patterns: [/\bsubscription/i, /\brecurring\b/i, /\bmembership\b/i, /\brenewal\b/i, /\bsaas\b/i, /\bott\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'insurance',
    patterns: [/\binsurance\b/i, /\bpolicy\b/i, /\blic\b/i, /\bpremium\b/i, /\bcoverage\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'personal-care',
    patterns: [/\bpersonal\s*care\b/i, /\bsalon\b/i, /\bbarber\b/i, /\bcosmetic/i, /\bgrooming\b/i, /\bbeauty\b/i, /\bspa\b/i, /\bhaircut\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'pets',
    patterns: [/\bpet/i, /\bdog\b/i, /\bcat\b/i, /\bvet\b/i, /\bveterinary\b/i, /\bpuppy\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'gift',
    patterns: [/\bgift/i, /\bdonation\b/i, /\bcharity\b/i, /\bpresent\b/i, /\bbirthday\b/i, /\bwedding\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'taxes',
    patterns: [/\btax/i, /\bgst\b/i, /\btds\b/i, /\bincome\s*tax\b/i, /\bduty\b/i, /\bcess\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'emi',
    patterns: [/\bemi\b/i, /\bloan\b/i, /\binstallment\b/i, /\bdebt\b/i, /\bmortgage\b/i, /\bcredit\s*card\s*bill\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'maintenance',
    patterns: [/\bmaintenance\b/i, /\brepair/i, /\bservice\b/i, /\bmechanic\b/i, /\bfix\b/i],
    preferredType: 'expense',
  },
  {
    iconId: 'baby',
    patterns: [/\bbaby\b/i, /\bchild/i, /\bkid/i, /\binfant\b/i, /\bdiaper\b/i],
    preferredType: 'expense',
  },

  // Income
  {
    iconId: 'salary',
    patterns: [/\bsalary\b/i, /\bpayroll\b/i, /\bpaycheck\b/i, /\bwage/i, /\bjob\b/i, /\bstipend\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'freelance',
    patterns: [/\bfreelance\b/i, /\bclient\b/i, /\bgig\b/i, /\bconsult/i, /\bcontract/i, /\bupwork\b/i, /\bfiverr\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'business',
    patterns: [/\bbusiness\b/i, /\bstartup\b/i, /\bcompany\b/i, /\bprofit\b/i, /\brevenue\b/i, /\bsales\b/i, /\bcommerce\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'investments',
    patterns: [/\binvest/i, /\bstock/i, /\bshare/i, /\bmutual\s*fund/i, /\btrading\b/i, /\bportfolio\b/i, /\bcapital\s*gain/i],
    preferredType: 'income',
  },
  {
    iconId: 'interest',
    patterns: [/\binterest\b/i, /\bdividend/i, /\bfd\b/i, /\bfixed\s*deposit\b/i, /\byield\b/i, /\brd\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'rental-income',
    patterns: [/\brental\s*income\b/i, /\brent\s*received\b/i, /\btenant\s*pay/i],
    preferredType: 'income',
  },
  {
    iconId: 'refunds',
    patterns: [/\brefund/i, /\breimburse/i, /\bcashback\b/i, /\breturn/i, /\breversal\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'bonus',
    patterns: [/\bbonus\b/i, /\baward\b/i, /\bincentive\b/i, /\bappreciation\b/i],
    preferredType: 'income',
  },
  {
    iconId: 'side-hustle',
    patterns: [/\bside\s*hustle\b/i, /\bextra\s*income\b/i, /\bmoonlight/i, /\bpart\s*time\b/i],
    preferredType: 'income',
  },
];

/**
 * Checks if a string specifically matches a recognized merchant or service brand.
 */
export function matchMerchantIcon(merchantOrTitle?: string | null): string | null {
  if (!merchantOrTitle) return null;
  const cleaned = merchantOrTitle.trim();
  if (!cleaned) return null;

  for (const brand of BRAND_RULES) {
    for (const pat of brand.patterns) {
      if (pat.test(cleaned)) {
        return brand.id;
      }
    }
  }
  return null;
}

/**
 * Automatically assigns an icon based on category name and optional type.
 */
export function matchCategoryIcon(categoryName?: string | null, type?: 'expense' | 'income'): string {
  if (!categoryName) {
    return type === 'income' ? 'salary' : 'other-expense';
  }
  const cleaned = categoryName.trim();
  if (!cleaned) {
    return type === 'income' ? 'salary' : 'other-expense';
  }

  // 1. First check if it matches a brand explicitly (e.g. category named "Netflix" or "Amazon")
  const brandMatch = matchMerchantIcon(cleaned);
  if (brandMatch) {
    return brandMatch;
  }

  // 2. Filter rules by preferredType if given
  const preferredRules = type
    ? CATEGORY_RULES.filter((r) => r.preferredType === type)
    : CATEGORY_RULES;

  for (const rule of preferredRules) {
    for (const pat of rule.patterns) {
      if (pat.test(cleaned)) {
        return rule.iconId;
      }
    }
  }

  // 3. Fallback across all category rules regardless of type
  for (const rule of CATEGORY_RULES) {
    for (const pat of rule.patterns) {
      if (pat.test(cleaned)) {
        return rule.iconId;
      }
    }
  }

  // 4. Fallback defaults
  return type === 'income' ? 'other-income' : 'other-expense';
}

/**
 * Intelligent transaction icon resolver.
 * Priority:
 *  1. If merchant or transaction title matches a known brand -> returns brand icon
 *  2. Else if category name is provided -> matches category icon
 *  3. Fallback according to transaction type
 */
export function matchTransactionIcon(
  merchantOrTitle?: string | null,
  categoryName?: string | null,
  type?: string | null
): string {
  const brandIcon = matchMerchantIcon(merchantOrTitle);
  if (brandIcon) {
    return brandIcon;
  }

  if (categoryName && categoryName !== 'Uncategorized') {
    return matchCategoryIcon(categoryName, type === 'income' ? 'income' : 'expense');
  }

  if (type === 'income') return 'salary';
  if (type === 'transfer') return 'transfer';
  return 'other-expense';
}

/**
 * Maps merchant titles and brand names to the most suitable seeded category.
 * e.g. "Uber Eats" -> "Food & Dining", "Uber" -> "Transportation", "Whole Foods" -> "Groceries"
 */
export function suggestCategoryForMerchant(
  merchantTitle?: string | null,
  type: 'expense' | 'income' = 'expense'
): string | null {
  if (!merchantTitle) return null;
  const t = merchantTitle.toLowerCase().trim();
  if (t.length < 2) return null;

  if (type === 'income') {
    if (/\b(salary|payroll|paycheck|direct\s*deposit|employer|stipend|wages)\b/i.test(t)) {
      return 'Salary';
    }
    if (/\b(freelance|client|upwork|fiverr|consulting|contract|invoice)\b/i.test(t)) {
      return 'Freelance';
    }
    if (/\b(side\s*hustle|gig|etsy|uber\s*driver|lyft\s*driver|doordash\s*driver)\b/i.test(t)) {
      return 'Side Hustle';
    }
    if (/\b(dividend|interest|stock|crypto|robinhood|fidelity|vanguard|yield|binance|coinbase)\b/i.test(t)) {
      return 'Investments';
    }
    if (/\b(bonus|reward|cashback|prize)\b/i.test(t)) {
      return 'Bonus';
    }
    if (/\b(gift|present|award)\b/i.test(t)) {
      return 'Gifts & Awards';
    }
    if (/\b(rent|tenant|lease|airbnb\s*host)\b/i.test(t)) {
      return 'Rental Income';
    }
    return null;
  }

  // Expense matching rules
  // 1. Food Delivery & Dining
  if (/\b(uber\s*eats|ubereats|doordash|door\s*dash|grubhub|postmates|swiggy|zomato|deliveroo|restaurant|cafe|coffee|dining|bistro|diner|pizza|burger|sushi|taco|bakery|bar\b|pub\b|brewery|starbucks|mcdonald|kfc|chipotle|subway|domino|wendy|taco\s*bell|dunkin|panera|cheesecake)\b/i.test(t)) {
    return 'Food & Dining';
  }

  // 2. Groceries
  if (/\b(whole\s*foods|trader\s*joe|safeway|kroger|costco|aldi|lidl|sprouts|heb|publix|wegmans|market\s*basket|grocery|groceries|supermarket|kirana|instamart|blinkit|dmart|d-mart)\b/i.test(t)) {
    return 'Groceries';
  }

  // 3. Transportation (Rideshare, Transit, Parking, Tolls)
  if (/\b(uber|lyft|ola|grab|taxi|cab\b|muni|metro|subway|transit|bus\b|train|amtrak|bart|caltrain|parking|parkwhiz|spothero|toll|fastrak|ezpass)\b/i.test(t)) {
    return 'Transportation';
  }

  // 4. Fuel & Gas Stations
  if (/\b(shell|chevron|exxon|mobil|bp\b|texaco|valero|speedway|76\b|marathon|circle\s*k|wawa|gas\s*station|petrol|diesel|fuel)\b/i.test(t)) {
    return 'Fuel';
  }

  // 5. Entertainment & Streaming Subscriptions
  if (/\b(netflix|spotify|hulu|disney|hbo|max\b|apple\s*tv|prime\s*video|paramount|peacock|youtube|yt\s*premium|cinema|amc|regal|steam|playstation|xbox|nintendo|audible)\b/i.test(t)) {
    return 'Entertainment';
  }

  // 6. Shopping & Retail
  if (/\b(amazon|walmart|target|best\s*buy|apple|apple\s*store|zara|h&m|nike|adidas|nordstrom|macy|ikea|home\s*depot|lowe|ebay|etsy|shein|temu|sephora|ulta)\b/i.test(t)) {
    return 'Shopping';
  }

  // 7. Housing & Rent
  if (/\b(rent\b|landlord|mortgage|property|apartment|housing|hoa\b|realty)\b/i.test(t)) {
    return 'Housing & Rent';
  }

  // 8. Utilities & Bills
  if (/\b(electricity|electric\b|water\b|gas\b|utility|utilities|internet|wifi|broadband|comcast|xfinity|at&t|verizon|t-mobile|spectrum|conedison|pge\b|airtel|jio)\b/i.test(t)) {
    return 'Utilities & Bills';
  }

  // 9. Subscriptions & Software
  if (/\b(adobe|figma|slack|notion|chatgpt|openai|github|google\s*one|icloud|dropbox|microsoft|office\s*365|canva|zoom)\b/i.test(t)) {
    return 'Subscriptions';
  }

  // 10. Health & Wellness
  if (/\b(pharmacy|cvs|walgreens|doctor|clinic|hospital|dental|dentist|gym|fitness|equinox|planet\s*fitness|crossfit|yoga)\b/i.test(t)) {
    return 'Healthcare';
  }

  return null;
}

