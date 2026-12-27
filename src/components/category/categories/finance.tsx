import React from 'react';
import {
  Landmark,
  PiggyBank,
  CreditCard,
  Wallet,
  Banknote,
  ArrowLeftRight,
  Receipt,
  Vault,
  Bitcoin,
} from 'lucide-react-native';
import type { IconProps } from '../types';

export const LandmarkBankIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Landmark size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const PiggyBankIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <PiggyBank size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const CreditCardIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <CreditCard size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const WalletIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Wallet size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const CashBanknoteIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Banknote size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const TransferIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <ArrowLeftRight size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const ReceiptBillIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Receipt size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const VaultIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Vault size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const CryptoIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Bitcoin size={size} color={color} strokeWidth={strokeWidth} style={style} />
);
