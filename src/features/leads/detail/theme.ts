import { useMemo } from 'react';

import { useTheme } from '@/theme';

export type LeadUi = {
  dark: boolean;
  purple: string;
  purpleDeep: string;
  purpleSoft: string;
  purpleBorder: string;
  ink: string;
  canvas: string;
  card: string;
  border: string;
  muted: string;
  label: string;
  subtle: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  chip: string;
  overlay: string;
};

export function useLeadUi(): LeadUi {
  const { colors, resolved } = useTheme();
  const dark = resolved === 'dark';
  return useMemo(
    () =>
      dark
        ? {
            dark,
            purple: '#A78BFA',
            purpleDeep: '#8B5CF6',
            purpleSoft: '#2A2140',
            purpleBorder: '#4C3D73',
            ink: colors.text,
            canvas: colors.background,
            card: colors.surface,
            border: colors.border,
            muted: colors.textSecondary,
            label: colors.textMuted,
            subtle: colors.surfaceMuted,
            danger: colors.danger,
            dangerSoft: colors.dangerSoft,
            success: colors.success,
            successSoft: colors.successSoft,
            warning: colors.warning,
            warningSoft: colors.warningSoft,
            chip: colors.surfaceMuted,
            overlay: 'rgba(0,0,0,0.55)',
          }
        : {
            dark,
            purple: '#8B5CF6',
            purpleDeep: '#7C3AED',
            purpleSoft: '#F3EEFF',
            purpleBorder: '#DDD6FE',
            ink: '#15202C',
            canvas: '#F5F5F5',
            card: '#FFFFFF',
            border: '#E5E7EB',
            muted: '#6B7280',
            label: '#98A2B3',
            subtle: '#F2F4F7',
            danger: '#D92D20',
            dangerSoft: '#FEF3F2',
            success: '#059669',
            successSoft: '#ECFDF5',
            warning: '#B45309',
            warningSoft: '#FFFBEB',
            chip: '#F2F4F7',
            overlay: 'rgba(16,24,40,0.45)',
          },
    [colors, dark]
  );
}

export function tint(hex: string, dark: boolean, lightBg: string) {
  return dark ? `${hex}33` : lightBg;
}
