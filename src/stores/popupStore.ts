import React from 'react';
import { create } from 'zustand';
import type {
  ActionModalOption,
  PopupButtonVariant,
  PopupVariant,
} from '@/components/ActionModal';

export interface PopupConfig {
  variant?: PopupVariant;
  title: string;
  description?: string;
  align?: 'center' | 'left';
  icon?: React.ReactNode;
  iconBgColor?: string;
  options?: ActionModalOption[];
  primaryButton?: {
    label: string;
    onPress: () => void;
    variant?: PopupButtonVariant | 'primary';
    icon?: React.ReactNode;
  };
  secondaryButton?: {
    label: string;
    onPress: () => void;
    variant?: PopupButtonVariant;
    icon?: React.ReactNode;
  };
  buttonLayout?: 'row' | 'column';
  cancelText?: string;
  onCancel?: () => void;
}

interface PopupState {
  currentPopup: PopupConfig | null;
  isOpen: boolean;
  show: (config: PopupConfig) => void;
  hide: () => void;
}

export const usePopupStore = create<PopupState>((set) => ({
  currentPopup: null,
  isOpen: false,
  show: (config) => set({ currentPopup: config, isOpen: true }),
  hide: () => set({ isOpen: false, currentPopup: null }),
}));

export const showPopup = (config: PopupConfig) => {
  usePopupStore.getState().show(config);
};

export const hidePopup = () => {
  usePopupStore.getState().hide();
};
