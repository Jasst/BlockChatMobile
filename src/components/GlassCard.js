// src/components/GlassCard.js
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, glassStyle, spacing } from '../styles';

export const GlassCard = ({ children, style, intensity = 20, ...props }) => (
  <View style={[styles.wrapper, style]} {...props}>
    <BlurView intensity={intensity} tint="dark" style={styles.blur}>
      {children}
    </BlurView>
  </View>
);

const styles = StyleSheet.create({
  wrapper: {
    ...glassStyle,
    backgroundColor: 'transparent',
  },
  blur: {
    flex: 1,
    padding: spacing.xxl,
    borderRadius: spacing.borderRadius,
    overflow: 'hidden',
  },
});