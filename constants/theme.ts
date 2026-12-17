export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  skeleton: string;
  overlay: string;
}

export const lightColors: ThemeColors = {
  background: '#F5F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F7',
  text: '#0F172A',
  textMuted: '#5B6478',
  border: '#E2E6F0',
  primary: '#5B4BE8',
  primaryText: '#FFFFFF',
  primarySoft: '#ECE9FF',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#C2410C',
  warningSoft: '#FFEDD5',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  skeleton: '#E3E6EE',
  overlay: 'rgba(15,23,42,0.55)',
};

export const darkColors: ThemeColors = {
  background: '#0B0D14',
  surface: '#151823',
  surfaceAlt: '#1E2230',
  text: '#F1F5F9',
  textMuted: '#A3AEC2',
  border: '#2A3042',
  primary: '#8E80FF',
  primaryText: '#0B0D14',
  primarySoft: '#262050',
  success: '#4ADE80',
  successSoft: '#0E2A19',
  warning: '#FB923C',
  warningSoft: '#33200F',
  danger: '#F87171',
  dangerSoft: '#341517',
  skeleton: '#232838',
  overlay: 'rgba(0,0,0,0.6)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;
export const fontSize = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28 } as const;
/** Minimum touch target recommended by accessibility guidelines. */
export const MIN_TOUCH = 48;
