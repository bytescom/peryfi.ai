import type { ImageSourcePropType } from 'react-native';
import type { Goal } from '@/db/types';

export interface GoalPreset {
  id: string;
  label: string;
  category: string;
  image: ImageSourcePropType;
  color: string;
  lightBg: string;
}

export const GOAL_PRESETS: GoalPreset[] = [
  {
    id: 'laptop',
    label: 'Gadgets & Tech',
    category: 'Shopping',
    image: require('../../../assets/goals/laptop.jpg'),
    color: '#8B5CF6', // vivid purple
    lightBg: '#F3E8FF',
  },
  {
    id: 'vacation',
    label: 'Trip & Vacation',
    category: 'Travel',
    image: require('../../../assets/goals/vacation.jpg'),
    color: '#0284C7', // ocean blue
    lightBg: '#E0F2FE',
  },
  {
    id: 'car',
    label: 'Vehicle & Transport',
    category: 'Transport',
    image: require('../../../assets/goals/car.jpg'),
    color: '#0D9488', // teal
    lightBg: '#CCFBF1',
  },
  {
    id: 'home',
    label: 'Home & Living',
    category: 'Living',
    image: require('../../../assets/goals/home.jpg'),
    color: '#D97706', // amber
    lightBg: '#FEF3C7',
  },
  {
    id: 'emergency',
    label: 'Emergency Fund',
    category: 'Savings',
    image: require('../../../assets/goals/emergency.jpg'),
    color: '#2F6B45', // forest green
    lightBg: '#E6EFE9',
  },
];

export interface ResolvedGoalVisual {
  imageSource: ImageSourcePropType;
  color: string;
  lightBg: string;
  category: string;
}

export function resolveGoalVisual(goal: Pick<Goal, 'name' | 'category' | 'imageUrl'>): ResolvedGoalVisual {
  const img = goal.imageUrl?.trim();

  // 1. Direct preset ID match
  if (img?.startsWith('preset:')) {
    const presetId = img.replace('preset:', '').trim();
    const match = GOAL_PRESETS.find((p) => p.id === presetId);
    if (match) {
      return {
        imageSource: match.image,
        color: match.color,
        lightBg: match.lightBg,
        category: goal.category || match.category,
      };
    }
  }

  // 2. Custom photo URI (file://, content://, https://)
  if (img && (img.startsWith('file:') || img.startsWith('content:') || img.startsWith('http:') || img.startsWith('https:') || img.startsWith('data:'))) {
    // Determine thematic color based on category or default to forest
    const categoryLower = (goal.category || '').toLowerCase();
    let color = '#2F6B45';
    let lightBg = '#E6EFE9';

    if (categoryLower.includes('travel') || categoryLower.includes('trip')) {
      color = '#0284C7';
      lightBg = '#E0F2FE';
    } else if (categoryLower.includes('shop') || categoryLower.includes('tech')) {
      color = '#8B5CF6';
      lightBg = '#F3E8FF';
    } else if (categoryLower.includes('car') || categoryLower.includes('vehicle')) {
      color = '#0D9488';
      lightBg = '#CCFBF1';
    } else if (categoryLower.includes('home') || categoryLower.includes('living')) {
      color = '#D97706';
      lightBg = '#FEF3C7';
    }

    return {
      imageSource: { uri: img },
      color,
      lightBg,
      category: goal.category || 'Savings',
    };
  }

  // 3. Heuristic matching based on name & category
  const text = `${goal.name} ${goal.category || ''}`.toLowerCase();

  if (/laptop|phone|iphone|macbook|ipad|gadget|tech|pc|device|watch|gaming|ps5|console/.test(text)) {
    const p = GOAL_PRESETS[0];
    return { imageSource: p.image, color: p.color, lightBg: p.lightBg, category: goal.category || p.category };
  }
  if (/trip|vacation|travel|flight|tour|holiday|paris|bali|japan|beach|cruise|hotel|resort/.test(text)) {
    const p = GOAL_PRESETS[1];
    return { imageSource: p.image, color: p.color, lightBg: p.lightBg, category: goal.category || p.category };
  }
  if (/car|bike|vehicle|auto|motorcycle|scooter|tesla|drive|ev/.test(text)) {
    const p = GOAL_PRESETS[2];
    return { imageSource: p.image, color: p.color, lightBg: p.lightBg, category: goal.category || p.category };
  }
  if (/home|house|flat|apartment|rent|furniture|living|interior|kitchen|property|down payment/.test(text)) {
    const p = GOAL_PRESETS[3];
    return { imageSource: p.image, color: p.color, lightBg: p.lightBg, category: goal.category || p.category };
  }

  // Default to emergency fund preset
  const p = GOAL_PRESETS[4];
  return {
    imageSource: p.image,
    color: p.color,
    lightBg: p.lightBg,
    category: goal.category || p.category,
  };
}
