import { Theme } from '@/constants/theme';
import React from 'react';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import type { IconProps } from '../types';

/**
 * Recognizable vector icons for popular merchants and services.
 * Designed with precise SVGs, respecting configurable size and color or authentic brand geometry.
 */

// Amazon
export const AmazonIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandAmazon, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    {/* A and smile curve */}
    <Path
      d="M3 14.5C7.5 18 14.5 18 19 14.5"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <Path
      d="M17.5 13.5L19.5 15L20.5 13"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M8.5 11C8.5 7.5 10 5.5 13 5.5C15 5.5 16 6.8 16 8.5V13"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Path
      d="M10.5 10C12 9.5 15.5 9 15.5 11.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

// Uber
export const UberIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.white, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="3" y="3" width="18" height="18" rx="5" fill={Theme.colors.black} />
    <Path
      d="M7 8V12C7 14.2 8.8 16 11 16C13.2 16 15 14.2 15 12V8"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

// Swiggy
export const SwiggyIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandSwiggy, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    {/* Swiggy location pin + curve silhouette */}
    <Path
      d="M12 2C8.13 2 5 5.13 5 9C5 13.5 10.5 19.5 11.5 20.6C11.8 20.9 12.2 20.9 12.5 20.6C13.5 19.5 19 13.5 19 9C19 5.13 15.87 2 12 2Z"
      stroke={color}
      strokeWidth={1.8}
    />
    <Path
      d="M11 6C13 6 14.5 7.5 14.5 9.5C14.5 11.5 12.5 12.5 10.5 13.5C9.5 14 8.5 14.8 8.5 16"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

// Zomato
export const ZomatoIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandZomato, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M7 8H17L8.5 16H17"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// Netflix
export const NetflixIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandNetflix, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M6 3V21M18 3V21"
      stroke={Theme.colors.brandNetflixDark}
      strokeWidth={3}
      strokeLinecap="round"
    />
    <Path
      d="M6 3L18 21"
      stroke={color}
      strokeWidth={3.2}
      strokeLinecap="round"
    />
  </Svg>
);

// Spotify
export const SpotifyIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandSpotify, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M6.5 9.5C9.8 8.5 14.2 8.7 17.5 10.3"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <Path
      d="M7.5 12.5C10.2 11.6 13.8 11.8 16.5 13.2"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Path
      d="M8.5 15.3C10.6 14.7 13.4 14.8 15.5 16"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
    />
  </Svg>
);

// YouTube
export const YouTubeIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandRed, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="4.5" width="19" height="15" rx="4.5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M10 8.5L15.5 12L10 15.5V8.5Z"
      fill={color}
      stroke={color}
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
  </Svg>
);

// Apple
export const AppleIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandApple, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M15.5 3C15.5 4.5 14.3 6 12.8 6C12.6 4.6 13.9 3.2 15.5 3Z"
      fill={color}
    />
    <Path
      d="M17.5 13.5C17.5 11 19.3 9.8 19.4 9.7C18.2 8 16.4 7.8 15.8 7.7C14.2 7.5 12.7 8.6 11.9 8.6C11 8.6 9.8 7.7 8.5 7.7C6.8 7.7 5.2 8.7 4.3 10.3C2.5 13.4 3.9 18 5.6 20.4C6.5 21.6 7.4 22.9 8.7 22.8C10 22.8 10.5 22 12.1 22C13.6 22 14.1 22.8 15.4 22.8C16.8 22.8 17.6 21.6 18.5 20.3C19.5 18.9 19.9 17.5 20 17.4C19.9 17.3 17.5 16.3 17.5 13.5Z"
      stroke={color}
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
  </Svg>
);

// Google
export const GoogleIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandGoogleBlue, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M12 11H18C18.2 14.5 15.5 18 12 18C8.7 18 6 15.3 6 12C6 8.7 8.7 6 12 6C13.8 6 15.3 6.8 16.4 7.8"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

// Starbucks
export const StarbucksIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandStarbucks, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={1.8} />
    <Circle cx="12" cy="12" r="6" stroke={color} strokeWidth={1.4} />
    {/* Mermaid crown tip */}
    <Path
      d="M10 9L12 7L14 9M12 7V13"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
    <Path
      d="M9.5 15C10.5 16 13.5 16 14.5 15"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </Svg>
);

// Adobe
export const AdobeIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandRed, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="2.5" width="19" height="19" rx="4" stroke={color} strokeWidth={1.6} />
    <Path
      d="M5 6H8.5L5 18V6Z"
      fill={color}
    />
    <Path
      d="M19 6H15.5L19 18V6Z"
      fill={color}
    />
    <Path
      d="M13.5 13.5L15 18H12.5L11.5 15H9.5"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
    />
  </Svg>
);

// Blinkit
export const BlinkitIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandBlinkit, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="2.5" width="19" height="19" rx="6" stroke={color} strokeWidth={1.8} />
    {/* Fast lightning in grocery box */}
    <Path
      d="M13 5L8 12.5H12.5L11 19L16 11.5H11.5L13 5Z"
      fill={color}
      stroke={color}
      strokeWidth={1}
      strokeLinejoin="round"
    />
  </Svg>
);

// Instamart
export const InstamartIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandSwiggy, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M4 7H20L18.5 18H5.5L4 7Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Path
      d="M9 7V5C9 3.9 9.9 3 11 3H13C14.1 3 15 3.9 15 5V7"
      stroke={color}
      strokeWidth={1.8}
    />
    <Path
      d="M12 10V15M9.5 12.5L14.5 12.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

// DMart
export const DMartIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandDMart, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="3" y="3" width="18" height="18" rx="4" stroke={color} strokeWidth={1.8} />
    <Path
      d="M7.5 7H11.5C14 7 15.5 8.8 15.5 12C15.5 15.2 14 17 11.5 17H7.5V7Z"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  </Svg>
);

// Walmart
export const WalmartIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandWalmart, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    {/* 6-star spark */}
    <Path
      d="M12 2.5V8M12 16V21.5"
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
    />
    <Path
      d="M3.8 7.3L8.5 10M15.5 14L20.2 16.7"
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
    />
    <Path
      d="M3.8 16.7L8.5 14M15.5 10L20.2 7.3"
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
    />
  </Svg>
);

// Airbnb
export const AirbnbIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandAirbnb, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M12 3C8.5 3 6 6 6 9.5C6 14 10.5 19 12 21C13.5 19 18 14 18 9.5C18 6 15.5 3 12 3Z"
      stroke={color}
      strokeWidth={1.8}
    />
    <Circle cx="12" cy="10" r="2.5" stroke={color} strokeWidth={1.8} />
  </Svg>
);

// PayPal
export const PayPalIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandPayPal, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M6.5 4H12C14.5 4 16 5.5 15.5 8C15 10.5 13 12 10.5 12H8L6.5 20H4L6.5 4Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Path
      d="M10 8H15.5C18 8 19.5 9.5 19 12C18.5 14.5 16.5 16 14 16H11.5L10.2 21H7.8L10 8Z"
      stroke={Theme.colors.brandPayPalSky}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

// Google Pay (GPay)
export const GPayIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandGoogleBlue, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="4.5" width="19" height="15" rx="3.5" stroke={color} strokeWidth={1.8} />
    <Path
      d="M10 9.5C9 9 7.8 9.5 7.5 10.5C7 12 8 13.5 9.5 13.5C10.5 13.5 11.2 13 11.5 12.2H9.5"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
    <Path
      d="M14 9.5V14.5M14 9.5H16.2C17.2 9.5 17.8 10.2 17.8 11.2C17.8 12.2 17.2 12.8 16.2 12.8H14"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);

// PhonePe
export const PhonePeIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandPhonePe, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={1.8} />
    {/* Devnagari/English P glyph */}
    <Path
      d="M9 7.5H13C14.8 7.5 16 8.7 16 10.5C16 12.3 14.8 13.5 13 13.5H9V17"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 13.5L15.5 17"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

// Paytm
export const PaytmIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandPaytm, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Rect x="2.5" y="4" width="19" height="16" rx="4" stroke={color} strokeWidth={1.8} />
    <Path
      d="M6.5 9H11.5M9 9V15"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
    <Path
      d="M14 9L15.5 12L17 9M15.5 12V15"
      stroke={Theme.colors.brandPaytmNavy}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

// Shell (Fuel)
export const ShellIcon: React.FC<IconProps> = ({ size = 24, color = Theme.colors.brandShell, style }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <Path
      d="M12 3C8 4.5 4 8 4 14C4 18 7.5 21 12 21C16.5 21 20 18 20 14C20 8 16 4.5 12 3Z"
      stroke={color}
      strokeWidth={1.8}
    />
    <Path
      d="M8 20L9.5 12M12 21V12M16 20L14.5 12"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
    />
  </Svg>
);
