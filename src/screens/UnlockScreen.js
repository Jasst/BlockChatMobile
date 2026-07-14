// src/screens/UnlockScreen.js
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Animated,
  Keyboard,
  TouchableWithoutFeedback,
  Vibration,
  TouchableOpacity,
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { colors, spacing, typography, glassStyle, commonStyles } from '../styles';
import { OvalButton } from '../components/OvalButton';
import useUserStore from '../store/userStore';
import { decryptMnemonic, clearEncryptedMnemonic, hasEncryptedMnemonic } from '../utils/secureStorage';
import DarkCrypto from '../shared/rn_crypto-client';
import { storage } from '../utils/storage';
import { API_BASE_URL } from '../config/constants';
import { initWebSocket, startHeartbeat, startStatusPolling, startUserStatusPolling } from '../shared/rn_core';

const MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30000;
const BIOMETRIC_PASSWORD_KEY = 'biometric_auth_password';

export default function UnlockScreen({ navigation }) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [lockoutTimer, setLockoutTimer] = useState(0);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricType, setBiometricType] = useState(null);
  const [hasBiometricPassword, setHasBiometricPassword] = useState(false);
  const [usePinMode, setUsePinMode] = useState(false);
  const [pin, setPin] = useState('');

  const { encryptedMnemonic, setAddress, setAuthenticated, setNeedsUnlock } = useUserStore();
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const lockoutIntervalRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  // ===== 1. Инициализация =====
  useEffect(() => {
    checkBiometricSetup();
    checkEncryptedMnemonicExists();
    loadAttemptsFromStorage();

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
        if (biometricAvailable && !isLocked && !loading) {
          attemptBiometricUnlock();
        }
      }
      appStateRef.current = nextAppState;
    });

    return () => {
      subscription.remove();
      if (lockoutIntervalRef.current) clearInterval(lockoutIntervalRef.current);
    };
  }, []);

  // ===== 2. Биометрия =====
  const checkBiometricSetup = async () => {
    try {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();

      if (compatible && enrolled) {
        const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
        setBiometricAvailable(true);

        if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
          setBiometricType('face');
        } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
          setBiometricType('fingerprint');
        } else {
          setBiometricType('biometric');
        }

        const savedPassword = await SecureStore.getItemAsync(BIOMETRIC_PASSWORD_KEY);
        setHasBiometricPassword(!!savedPassword);

        if (savedPassword) {
          setTimeout(() => attemptBiometricUnlock(), 800);
        }
      }
    } catch (e) {
      console.log('[Unlock] Biometric check failed:', e);
    }
  };

  const checkEncryptedMnemonicExists = async () => {
    const hasEncrypted = await hasEncryptedMnemonic();
    if (!hasEncrypted && !encryptedMnemonic) {
      Alert.alert(
        'No Encrypted Wallet',
        'No encrypted wallet found. Please log in with your mnemonic phrase.',
        [{ text: 'Go to Login', onPress: () => navigation.replace('Login') }]
      );
    }
  };

  const loadAttemptsFromStorage = async () => {
    const savedAttempts = await storage.getItem('unlock_attempts');
    const savedLockoutEnd = await storage.getItem('lockout_end_time');

    if (savedLockoutEnd) {
      const endTime = parseInt(savedLockoutEnd);
      const now = Date.now();
      if (now < endTime) {
        const remainingSeconds = Math.ceil((endTime - now) / 1000);
        setIsLocked(true);
        setLockoutTimer(remainingSeconds);
        startLockoutTimer(remainingSeconds);
      } else {
        await storage.removeItem('lockout_end_time');
        setAttempts(parseInt(savedAttempts) || 0);
      }
    } else {
      setAttempts(parseInt(savedAttempts) || 0);
    }
  };

  // ===== 3. Анимация тряски =====
  const shake = useCallback(() => {
    Vibration.vibrate([0, 50, 50, 50]);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 12, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -12, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  // ===== 4. Блокировка =====
  const startLockoutTimer = (seconds) => {
    setLockoutTimer(seconds);

    lockoutIntervalRef.current = setInterval(async () => {
      setLockoutTimer(prev => {
        if (prev <= 1) {
          clearInterval(lockoutIntervalRef.current);
          setIsLocked(false);
          setAttempts(0);
          storage.removeItem('unlock_attempts');
          storage.removeItem('lockout_end_time');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const triggerLockout = useCallback(async () => {
    setIsLocked(true);
    const endTime = Date.now() + LOCKOUT_DURATION_MS;
    await storage.setItem('lockout_end_time', endTime.toString());
    startLockoutTimer(LOCKOUT_DURATION_MS / 1000);
  }, []);

  // ===== 5. Биометрическая разблокировка =====
  const attemptBiometricUnlock = async () => {
    if (!biometricAvailable || isLocked || loading) return;

    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Dark Messenger',
        fallbackLabel: 'Use password instead',
        cancelLabel: 'Cancel',
        disableDeviceFallback: true,
      });

      if (result.success) {
        const savedPassword = await SecureStore.getItemAsync(BIOMETRIC_PASSWORD_KEY);
        if (savedPassword) {
          setPassword(savedPassword);
          await performUnlock(savedPassword, true);
        } else {
          Alert.alert(
            'Biometric Auth',
            'Enter your password once to enable biometric unlock in the future.',
            [{ text: 'OK' }]
          );
        }
      }
    } catch (e) {
      console.log('[Unlock] Biometric error:', e);
    }
  };

  // ===== 6. Сохранение пароля для биометрии =====
  const savePasswordForBiometric = async (pwd) => {
    try {
      await SecureStore.setItemAsync(BIOMETRIC_PASSWORD_KEY, pwd, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      setHasBiometricPassword(true);
    } catch (e) {
      console.warn('Failed to save biometric password:', e);
    }
  };

  // ===== 7. Основная логика разблокировки (исправлена) =====
  const performUnlock = async (pwd, fromBiometric = false) => {
    if (!pwd.trim()) {
      shake();
      return { success: false, error: 'empty' };
    }

    if (isLocked) {
      return { success: false, error: 'locked' };
    }

    setLoading(true);
    Keyboard.dismiss();

    try {
      // Расшифровываем мнемонику с помощью введённого пароля
      const mnemonic = await decryptMnemonic(encryptedMnemonic, pwd);

      if (!mnemonic) {
        const newAttempts = attempts + 1;
        setAttempts(newAttempts);
        await storage.setItem('unlock_attempts', newAttempts.toString());

        shake();

        if (newAttempts >= MAX_ATTEMPTS) {
          await triggerLockout();
          setLoading(false);
          return { success: false, error: 'max_attempts' };
        }

        setLoading(false);
        return { success: false, error: 'wrong_password' };
      }

      // УСПЕХ
      setAttempts(0);
      await storage.removeItem('unlock_attempts');
      await storage.removeItem('lockout_end_time');
      Vibration.vibrate([0, 80, 50, 80]);

      // Если разблокировка прошла успешно и биометрия доступна, но пароль ещё не сохранён для биометрии
      if (!fromBiometric && biometricAvailable && !hasBiometricPassword) {
        await savePasswordForBiometric(pwd);
      }

      // Получаем ключи из мнемоники
      const keys = await DarkCrypto.deriveKeyPair(mnemonic);
      const { address } = keys;

      // ✅ БЕЗОПАСНОСТЬ: НЕ сохраняем мнемонику в открытом виде!
      // await storage.setItem('mnemonic', mnemonic);   // УДАЛЕНО

      await storage.setItem('userAddress', address);
      setAddress(address);
      setAuthenticated(true);
      setNeedsUnlock(false, null);

      // Получаем nonce, если его нет
      let nonce = await storage.getItem('nonce');
      if (!nonce) {
        try {
          const nonceRes = await fetch(`${API_BASE_URL}/nonce`);
          if (nonceRes.ok) {
            const nonceData = await nonceRes.json();
            nonce = nonceData.nonce;
            await storage.setItem('nonce', nonce);
          }
        } catch (e) {
          console.warn('Nonce fetch failed:', e);
        }
      }

      // Инициализируем WebSocket и фоновые процессы
      await initWebSocket();
      startHeartbeat();
      startStatusPolling();
      startUserStatusPolling();

      setLoading(false);
      return { success: true, address };

    } catch (error) {
      console.error('[Unlock] Error:', error);
      shake();
      setLoading(false);
      return { success: false, error: 'unknown' };
    }
  };

  const handleUnlock = async () => {
    const result = await performUnlock(password);

    if (result.success) {
      navigation.replace('Main');
    } else if (result.error === 'max_attempts') {
      Alert.alert(
        '🔒 Too Many Attempts',
        `Your wallet is temporarily locked. Please wait ${LOCKOUT_DURATION_MS / 1000} seconds before trying again.`,
        [{ text: 'OK' }]
      );
      setPassword('');
    } else if (result.error === 'wrong_password') {
      Alert.alert(
        '❌ Wrong Password',
        `Attempt ${attempts + 1} of ${MAX_ATTEMPTS}. Please try again.`,
        [{ text: 'OK' }]
      );
      setPassword('');
    } else if (result.error === 'locked') {
      Alert.alert('🔒 Locked', `Please wait ${lockoutTimer} seconds.`);
    }
  };

  // ===== 8. PIN =====
  const handlePinUnlock = async () => {
    if (pin.length !== 6) {
      shake();
      return;
    }
    const result = await performUnlock(pin);
    if (result.success) {
      navigation.replace('Main');
    } else {
      setPin('');
      shake();
    }
  };

  // ===== 9. Логаут =====
  const handleLogout = () => {
    Alert.alert(
      '🚪 Log Out',
      'This will permanently delete your encrypted wallet from this device. You will need to enter your 24-word mnemonic phrase to log in again.\n\nAre you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            await clearEncryptedMnemonic();
            await SecureStore.deleteItemAsync(BIOMETRIC_PASSWORD_KEY);
            await storage.removeItem('unlock_attempts');
            await storage.removeItem('lockout_end_time');
            setNeedsUnlock(false, null);
            navigation.replace('Login');
          },
        },
      ]
    );
  };

  const handleForgotPassword = () => {
    Alert.alert(
      'Forgot Password?',
      'Your encrypted wallet can only be unlocked with the correct password.\n\nYou have two options:\n\n1. Try to remember your password\n2. Log out and restore your wallet using your 24-word mnemonic phrase',
      [
        { text: 'Try Again', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: handleLogout },
      ]
    );
  };

  const getBiometricIcon = () => {
    if (biometricType === 'face') return 'scan-outline';
    if (biometricType === 'fingerprint') return 'finger-print-outline';
    return 'lock-open-outline';
  };

  const getBiometricLabel = () => {
    if (biometricType === 'face') return 'Use Face ID';
    if (biometricType === 'fingerprint') return 'Use Fingerprint';
    return 'Use Biometrics';
  };

  // ===== RENDER =====
  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <View style={localStyles.container}>
        <BlurView intensity={20} tint="dark" style={[localStyles.card, glassStyle]}>
          <View style={localStyles.logoContainer}>
            <Ionicons name="shield-checkmark" size={40} color={colors.accent} />
          </View>

          <Text style={localStyles.title}>🔐 Unlock Wallet</Text>
          <Text style={localStyles.subtitle}>
            Your encrypted wallet was found.{'\n'}Enter password to unlock.
          </Text>

          {biometricAvailable && hasBiometricPassword && !isLocked && (
            <TouchableOpacity
              style={localStyles.biometricBtn}
              onPress={attemptBiometricUnlock}
              activeOpacity={0.8}
            >
              <Ionicons name={getBiometricIcon()} size={32} color={colors.accent} />
              <Text style={localStyles.biometricText}>{getBiometricLabel()}</Text>
            </TouchableOpacity>
          )}

          <View style={localStyles.modeToggle}>
            <TouchableOpacity
              style={[localStyles.modeBtn, !usePinMode && localStyles.modeBtnActive]}
              onPress={() => { setUsePinMode(false); setPin(''); }}
            >
              <Text style={[localStyles.modeText, !usePinMode && localStyles.modeTextActive]}>Password</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[localStyles.modeBtn, usePinMode && localStyles.modeBtnActive]}
              onPress={() => { setUsePinMode(true); setPassword(''); }}
            >
              <Text style={[localStyles.modeText, usePinMode && localStyles.modeTextActive]}>PIN</Text>
            </TouchableOpacity>
          </View>

          <Animated.View style={{ transform: [{ translateX: shakeAnim }], width: '100%' }}>
            {!usePinMode ? (
              <View style={localStyles.inputWrapper}>
                <TextInput
                  style={[localStyles.input, isLocked && localStyles.inputLocked]}
                  placeholder="Enter password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  autoFocus
                  editable={!isLocked}
                  onSubmitEditing={handleUnlock}
                  returnKeyType="done"
                  textContentType="password"
                />
                <TouchableOpacity
                  style={localStyles.eyeBtn}
                  onPress={() => setShowPassword(!showPassword)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={localStyles.pinContainer}>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <View key={i} style={[
                    localStyles.pinDot,
                    pin.length > i && localStyles.pinDotFilled,
                    isLocked && localStyles.pinDotLocked
                  ]} />
                ))}
                <TextInput
                  style={localStyles.pinInput}
                  value={pin}
                  onChangeText={(text) => {
                    if (text.length <= 6 && /^\d*$/.test(text)) {
                      setPin(text);
                      if (text.length === 6) {
                        setTimeout(() => handlePinUnlock(), 100);
                      }
                    }
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  editable={!isLocked}
                  autoFocus
                />
              </View>
            )}
          </Animated.View>

          {isLocked && (
            <View style={localStyles.lockoutBanner}>
              <Ionicons name="time-outline" size={18} color={colors.danger} />
              <Text style={localStyles.lockoutText}>
                🔒 Locked. Try again in {lockoutTimer}s
              </Text>
            </View>
          )}

          {!isLocked && attempts > 0 && (
            <View style={localStyles.attemptsContainer}>
              <View style={localStyles.attemptsBar}>
                {Array.from({ length: MAX_ATTEMPTS }).map((_, i) => (
                  <View key={i} style={[
                    localStyles.attemptDot,
                    i < attempts && localStyles.attemptDotUsed
                  ]} />
                ))}
              </View>
              <Text style={localStyles.attemptsText}>
                Attempt {attempts} of {MAX_ATTEMPTS}
              </Text>
            </View>
          )}

          {!usePinMode && (
            <OvalButton
              title={loading ? 'Unlocking…' : '🔓 Unlock Wallet'}
              primary
              loading={loading}
              onPress={handleUnlock}
              style={[localStyles.fullWidth, (isLocked || loading) && localStyles.disabledBtn]}
              disabled={loading || isLocked || !password.trim()}
            />
          )}

          <View style={localStyles.footerActions}>
            <TouchableOpacity onPress={handleForgotPassword}>
              <Text style={localStyles.footerLink}>Forgot password?</Text>
            </TouchableOpacity>

            <View style={localStyles.divider} />

            <TouchableOpacity onPress={handleLogout}>
              <Text style={[localStyles.footerLink, localStyles.dangerLink]}>
                🚪 Log out & clear data
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={localStyles.securityNote}>
            🔒 Your keys never leave this device
          </Text>
        </BlurView>
      </View>
    </TouchableWithoutFeedback>
  );
}

// ===== ЛОКАЛЬНЫЕ СТИЛИ (без изменений) =====
const localStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    padding: spacing.xxl,
    ...glassStyle,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: spacing.xl,
    width: 80,
    height: 80,
    borderRadius: spacing.borderRadius,
    backgroundColor: colors.accentBg,
    justifyContent: 'center',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: 'rgba(108, 92, 231, 0.3)',
  },
  title: {
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
    color: colors.textMain,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: typography.fontSize.base,
    color: colors.textMuted,
    marginBottom: spacing.xl,
    textAlign: 'center',
    lineHeight: 22,
  },
  biometricBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    marginBottom: spacing.lg,
    backgroundColor: colors.accentBg,
    borderRadius: spacing.borderRadiusSmall,
    borderWidth: 1,
    borderColor: 'rgba(108, 92, 231, 0.2)',
  },
  biometricText: {
    color: colors.accent,
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.sm,
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.bgDark,
    borderRadius: spacing.borderRadiusFull,
    padding: spacing.xs,
    marginBottom: spacing.lg,
    width: '100%',
  },
  modeBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: colors.accent,
  },
  modeText: {
    color: colors.textMuted,
    fontWeight: typography.fontWeight.medium,
    fontSize: typography.fontSize.sm,
  },
  modeTextActive: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    position: 'relative',
    width: '100%',
  },
  input: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: spacing.borderRadiusFull,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    paddingRight: spacing.xxxl,
    color: colors.textMain,
    fontSize: typography.fontSize.md,
  },
  inputLocked: {
    borderColor: colors.danger,
    opacity: 0.6,
  },
  eyeBtn: {
    position: 'absolute',
    right: spacing.md,
    padding: spacing.xs,
  },
  pinContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
    width: '100%',
    position: 'relative',
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.glassBorder,
    marginHorizontal: spacing.sm,
  },
  pinDotFilled: {
    backgroundColor: colors.accent,
  },
  pinDotLocked: {
    backgroundColor: colors.danger,
    opacity: 0.5,
  },
  pinInput: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0,
  },
  lockoutBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerBg,
    borderRadius: spacing.borderRadiusSmall,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
    width: '100%',
  },
  lockoutText: {
    color: colors.danger,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  attemptsContainer: {
    alignItems: 'center',
    marginBottom: spacing.lg,
    width: '100%',
  },
  attemptsBar: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  attemptDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.glassBorder,
  },
  attemptDotUsed: {
    backgroundColor: colors.danger,
  },
  attemptsText: {
    color: colors.danger,
    fontSize: typography.fontSize.sm,
    opacity: 0.8,
  },
  fullWidth: {
    width: '100%',
    marginTop: spacing.xs,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  footerActions: {
    marginTop: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
  },
  divider: {
    width: 40,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginVertical: spacing.xs,
  },
  footerLink: {
    color: colors.textMuted,
    fontSize: typography.fontSize.md,
  },
  dangerLink: {
    color: colors.danger,
  },
  securityNote: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.lg,
    textAlign: 'center',
    opacity: 0.6,
  },
});