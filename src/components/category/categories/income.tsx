import React from 'react';
import {
  Banknote,
  Laptop,
  Store,
  TrendingUp,
  Percent,
  Building,
  RotateCcw,
  Award,
  Rocket,
  Coins,
} from 'lucide-react-native';
import type { IconProps } from '../types';

export const SalaryIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Banknote size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const FreelanceIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Laptop size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const BusinessIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Store size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const InvestmentsIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <TrendingUp size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const InterestIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Percent size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const RentalIncomeIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Building size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const RefundsIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <RotateCcw size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const BonusAwardIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Award size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const SideHustleIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Rocket size={size} color={color} strokeWidth={strokeWidth} style={style} />
);

export const OtherIncomeIcon: React.FC<IconProps> = ({ size = 20, color = 'currentColor', strokeWidth = 2, style }) => (
  <Coins size={size} color={color} strokeWidth={strokeWidth} style={style} />
);
