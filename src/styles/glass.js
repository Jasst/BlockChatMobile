// src/styles/glass.js
import { colors } from './colors';
import { spacing } from './spacing';

export const glassStyle = {
  backgroundColor: colors.glassBg,
  borderWidth: 1,
  borderColor: colors.glassBorder,
  borderRadius: spacing.borderRadius,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.3,
  shadowRadius: 32,
  elevation: 8,
  overflow: 'hidden',
};

// Для карточек внутри BlurView (без фона, только рамка)
export const glassBorderOnly = {
  borderWidth: 1,
  borderColor: colors.glassBorder,
  borderRadius: spacing.borderRadius,
  overflow: 'hidden',
};