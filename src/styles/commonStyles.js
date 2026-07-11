// src/styles/common.js
import { StyleSheet } from 'react-native';
import { colors } from './colors';
import { spacing } from './spacing';
import { typography } from './typography';
import { glassStyle, glassBorderOnly } from './glass';

export const commonStyles = StyleSheet.create({
  // ===== КОНТЕЙНЕРЫ =====
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    padding: spacing.lg,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  fullHeight: {
    height: '100%',
  },

  // ===== КАРТОЧКИ =====
  card: {
    ...glassStyle,
    padding: spacing.xl,
    marginBottom: spacing.md,
  },
  cardSmall: {
    ...glassStyle,
    padding: spacing.lg,
    marginBottom: spacing.sm,
  },

  // ===== ЗАГОЛОВКИ =====
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerTitle: {
    color: colors.textMain,
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
  },
  headerSubtitle: {
    color: colors.textMuted,
    fontSize: typography.fontSize.lg,
  },

  // ===== ТЕКСТ =====
  text: {
    color: colors.textMain,
    fontSize: typography.fontSize.base,
  },
  textMuted: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  textSmall: {
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
  },
  label: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    textTransform: 'uppercase',
    letterSpacing: typography.letterSpacing.wide,
    marginBottom: spacing.xs,
  },

  // ===== ИНПУТЫ =====
  input: {
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: spacing.borderRadiusFull,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.textMain,
    fontSize: typography.fontSize.md,
    marginBottom: spacing.md,
  },
  inputMultiline: {
    minHeight: 80,
    textAlignVertical: 'top',
    borderRadius: spacing.borderRadiusSmall,
  },
  inputWithIcon: {
    paddingRight: 48,
  },

  // ===== КНОПКИ (базовые) =====
  button: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: spacing.borderRadiusFull,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  buttonText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.md,
  },
  buttonOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  buttonOutlineText: {
    color: colors.accent,
  },
  buttonDanger: {
    backgroundColor: colors.danger,
  },

  // ===== АВАТАРКИ =====
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  avatarLarge: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarSmall: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  avatarText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.lg,
  },
  avatarTextSmall: {
    fontSize: typography.fontSize.sm,
  },

  // ===== ЭЛЕМЕНТЫ СПИСКА =====
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  listItemPressable: {
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  listItemActive: {
    backgroundColor: 'rgba(108,92,231,0.08)',
  },

  // ===== МОДАЛЬНЫЕ ОКНА =====
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalOverlayCenter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    ...glassStyle,
    maxHeight: '85%',
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    borderTopLeftRadius: spacing.borderRadius,
    borderTopRightRadius: spacing.borderRadius,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  modalCardCenter: {
    borderRadius: spacing.borderRadius,
    maxWidth: 500,
    width: '100%',
    padding: spacing.xxl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  modalTitle: {
    color: colors.textMain,
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
  },

  // ===== РАЗДЕЛИТЕЛИ =====
  divider: {
    height: 1,
    backgroundColor: colors.glassBorder,
    marginVertical: spacing.lg,
  },
  dividerHorizontal: {
    width: 1,
    backgroundColor: colors.glassBorder,
    marginHorizontal: spacing.md,
  },

  // ===== СТРОКИ =====
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gap: {
    gap: spacing.md,
  },

  // ===== ПУСТЫЕ СОСТОЯНИЯ =====
  empty: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xxxl,
    fontSize: typography.fontSize.lg,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.huge,
  },
  emptyIcon: {
    opacity: 0.3,
  },
  emptySub: {
    color: '#666666',
    fontSize: typography.fontSize.md,
    marginTop: spacing.sm,
  },

  // ===== РАЗНОЕ =====
  centeredContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  absoluteFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
});