import React from 'react';

export const FragGrenadeIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 18,
  color = 'currentColor',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M10 3h4v2.5h-4z" fill={color} opacity="0.9" />
    <path d="M14 4h3.2c1 0 1.8.8 1.8 1.8V9h-1.8V6.2c0-.4-.3-.7-.7-.7H14V4z" fill={color} opacity="0.85" />
    <circle cx="8.5" cy="5" r="1.4" stroke={color} strokeWidth="1.4" />
    <path
      d="M7.6 10.5C7.6 8.3 9.5 6.8 12 6.8s4.4 1.5 4.4 3.7v4.4c0 2.9-2 5.3-4.4 5.3s-4.4-2.4-4.4-5.3v-4.4z"
      fill={color}
      fillOpacity="0.18"
      stroke={color}
      strokeWidth="1.7"
    />
    <path d="M8.1 11.2h7.8M8.1 14.8h7.8M12 7.2v12.8" stroke={color} strokeWidth="1.15" opacity="0.72" />
  </svg>
);

export const ArmorPlateIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 15,
  color = 'currentColor',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 2.5L4.5 5.8v5.4c0 4.8 3.2 8.9 7.5 10.3 4.3-1.4 7.5-5.5 7.5-10.3V5.8L12 2.5z"
      fill={color}
      fillOpacity="0.2"
      stroke={color}
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M8.2 9.2h7.6M8.2 13h7.6" stroke={color} strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
  </svg>
);

export const StarRatingIcon: React.FC<{ filled: boolean; size?: number }> = ({
  filled,
  size = 14,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 2.8l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.7 6.6 19.6l1-6.1-4.4-4.3 6.1-.9L12 2.8z"
      fill={filled ? '#e09a44' : 'rgba(92,96,102,0.28)'}
      stroke={filled ? '#f4c682' : 'rgba(160,164,160,0.4)'}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);
