// DHT Design System – Brand Colors & Tokens

export const colors = {
  brand: {
    primary: '#22C55E',
    dark: '#15803D',
    light: '#DCFCE7',
    accent: '#10B981',
  },
  status: {
    danger: '#EF4444',
    dangerLight: '#FEE2E2',
    warning: '#F59E0B',
    warningLight: '#FEF3C7',
    success: '#22C55E',
    successLight: '#DCFCE7',
    info: '#3B82F6',
    infoLight: '#DBEAFE',
  },
  neutral: {
    900: '#0F172A',
    800: '#1E293B',
    700: '#334155',
    600: '#475569',
    500: '#64748B',
    400: '#94A3B8',
    300: '#CBD5E1',
    200: '#E2E8F0',
    100: '#F1F5F9',
    50: '#F8FAFC',
    white: '#FFFFFF',
  },
  // Condition-specific accent colors
  conditions: {
    hypertension: '#EF4444', // red
    diabetes: '#F59E0B',     // amber
    heart: '#EC4899',        // pink
  },
} as const;

export const typography = {
  fontFamily: {
    sans: 'Inter, system-ui, sans-serif',
    sansAr: 'Cairo, Noto Sans Arabic, sans-serif',
    mono: 'JetBrains Mono, monospace',
  },
  fontSize: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
  },
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

// Alert level → color mapping
export const alertColors: Record<string, string> = {
  info: colors.status.info,
  warning: colors.status.warning,
  high: '#F97316', // orange
  critical: colors.status.danger,
  emergency: '#7C3AED', // purple
};
