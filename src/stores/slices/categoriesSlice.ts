import type { StateCreator } from 'zustand';
import {
  createCategory,
  getCategories,
  setCategoryHidden,
  updateCategory,
  type CategoryInput,
} from '../../db/queries/categories';
import type { Category } from '../../db/types';
import { recordActivity } from '../../utils/activityLog';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';
import type { FinanceState } from '../financeState';

export interface CategoriesSlice {
  categories: Category[];
  reloadCategories: () => Promise<void>;
  addCategory: (input: CategoryInput) => Promise<string>;
  editCategory: (id: string, input: Partial<CategoryInput>) => Promise<void>;
  hideCategory: (id: string, hidden: boolean) => Promise<void>;
}

export const createCategoriesSlice: StateCreator<FinanceState, [], [], CategoriesSlice> = (set, get) => ({
  categories: [],

  reloadCategories: async () => {
    const categories = await getCategories();
    set({ categories });
  },

  addCategory: async (input) => {
    const id = await createCategory(input);
    await get().reloadCategories();
    scheduleBackgroundSync();
    recordActivity('Added a category', input.name);
    return id;
  },

  editCategory: async (id, input) => {
    await updateCategory(id, input);
    await get().reloadCategories();
    scheduleBackgroundSync();
    recordActivity('Updated a category', input.name);
  },

  hideCategory: async (id, hidden) => {
    const existing = get().categories.find((category) => category.id === id);
    await setCategoryHidden(id, hidden);
    await get().reloadCategories();
    scheduleBackgroundSync();
    recordActivity(hidden ? 'Hid a category' : 'Showed a category', existing?.name);
  },
});
