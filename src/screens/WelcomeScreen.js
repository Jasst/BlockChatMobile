// src/screens/WelcomeScreen.js
import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  StatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, spacing, typography, glassStyle } from '../styles';
import { OvalButton } from '../components/OvalButton';
import { Ionicons } from '@expo/vector-icons';
import useUserStore from '../store/userStore';

const { width, height } = Dimensions.get('window');

export default function WelcomeScreen() {
  const navigation = useNavigation();
  const { isAuthenticated, address } = useUserStore();

  const fadeAnim = React.useRef(new Animated.Value(0)).current;
  const slideAnim = React.useRef(new Animated.Value(50)).current;
  const scaleAnim = React.useRef(new Animated.Value(0.9)).current;

  useEffect(() => {
    if (isAuthenticated && address) {
      navigation.replace('Main');
      return;
    }

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isAuthenticated, address]);

  const handleLogin = () => {
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start(() => {
      navigation.navigate('Login');
    });
  };

  const handleCreateWallet = () => {
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start(() => {
      navigation.navigate('CreateWallet');
    });
  };

  return (
    <View style={localStyles.container}>
      <StatusBar barStyle="light-content" />

      <LinearGradient
        colors={['#0a0a0f', '#1a1a2e', '#0a0a0f']}
        style={localStyles.gradient}
      />

      <View style={[localStyles.glowCircle, localStyles.glowCircle1]} />
      <View style={[localStyles.glowCircle, localStyles.glowCircle2]} />

      <Animated.View
        style={[
          localStyles.content,
          {
            opacity: fadeAnim,
            transform: [
              { translateY: slideAnim },
              { scale: scaleAnim },
            ],
          },
        ]}
      >
        <View style={localStyles.logoContainer}>
          <View style={localStyles.logo}>
            <Ionicons name="shield-checkmark" size={48} color={colors.accent} />
          </View>
          <View style={localStyles.logoRing} />
        </View>

        <Text style={localStyles.title}>Dark Messenger</Text>
        <Text style={localStyles.subtitle}>Decentralized • Encrypted • Secure</Text>

        <View style={localStyles.features}>
          <View style={localStyles.featureItem}>
            <Ionicons name="lock-closed" size={16} color={colors.accent} />
            <Text style={localStyles.featureText}>End-to-end encryption</Text>
          </View>
          <View style={localStyles.featureItem}>
            <Ionicons name="git-network" size={16} color={colors.accent} />
            <Text style={localStyles.featureText}>Decentralized network</Text>
          </View>
          <View style={localStyles.featureItem}>
            <Ionicons name="wallet" size={16} color={colors.accent} />
            <Text style={localStyles.featureText}>Built-in crypto wallet</Text>
          </View>
        </View>

        <BlurView intensity={20} tint="dark" style={[localStyles.card, glassStyle]}>
          <OvalButton
            title="🔑 Login with Mnemonic"
            primary
            onPress={handleLogin}
            style={localStyles.fullWidth}
            icon={<Ionicons name="key" size={18} color="#fff" style={{ marginRight: 8 }} />}
          />

          <View style={localStyles.divider}>
            <View style={localStyles.dividerLine} />
            <Text style={localStyles.dividerText}>or</Text>
            <View style={localStyles.dividerLine} />
          </View>

          <OvalButton
            title="✨ Create New Wallet"
            onPress={handleCreateWallet}
            style={[localStyles.fullWidth, localStyles.outlineBtn]}
            icon={<Ionicons name="add-circle" size={18} color={colors.accent} style={{ marginRight: 8 }} />}
          />
        </BlurView>

        <Text style={localStyles.footer}>
          By continuing, you agree to our Terms of Service
        </Text>
      </Animated.View>
    </View>
  );
}

// ===== ЛОКАЛЬНЫЕ СТИЛИ (только уникальные) =====
const localStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  glowCircle: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.15,
  },
  glowCircle1: {
    width: 300,
    height: 300,
    backgroundColor: colors.accent,
    top: height * 0.1,
    left: -50,
  },
  glowCircle2: {
    width: 250,
    height: 250,
    backgroundColor: '#00b894',
    bottom: height * 0.15,
    right: -30,
  },
  content: {
    width: '100%',
    paddingHorizontal: spacing.xxxl,
    alignItems: 'center',
  },
  logoContainer: {
    width: 100,
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  logo: {
    width: 80,
    height: 80,
    borderRadius: spacing.borderRadius,
    backgroundColor: 'rgba(108, 92, 231, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(108, 92, 231, 0.3)',
  },
  logoRing: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: spacing.borderRadius,
    borderWidth: 2,
    borderColor: 'rgba(108, 92, 231, 0.2)',
  },
  title: {
    fontSize: typography.fontSize.giant,
    fontWeight: typography.fontWeight.bold,
    color: colors.textMain,
    marginBottom: spacing.sm,
    textAlign: 'center',
    letterSpacing: typography.letterSpacing.tight,
  },
  subtitle: {
    fontSize: typography.fontSize.lg,
    color: colors.textMuted,
    marginBottom: spacing.xxxl,
    textAlign: 'center',
    letterSpacing: typography.letterSpacing.wide,
  },
  features: {
    alignItems: 'flex-start',
    marginBottom: spacing.xxxl,
    gap: spacing.sm,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  featureText: {
    color: colors.textMuted,
    fontSize: typography.fontSize.md,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    padding: spacing.xxl,
    alignItems: 'center',
    borderRadius: spacing.borderRadius,
    ...glassStyle,
  },
  fullWidth: {
    width: '100%',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginVertical: spacing.xl,
    gap: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.glassBorder,
  },
  dividerText: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  outlineBtn: {
    borderColor: colors.accent,
    borderWidth: 1.5,
    backgroundColor: 'transparent',
  },
  footer: {
    color: 'rgba(255,255,255,0.3)',
    fontSize: typography.fontSize.sm,
    marginTop: spacing.xxl,
    textAlign: 'center',
  },
});