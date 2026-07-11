// src/screens/LoginScreen.js
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  Switch,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, spacing, typography, glassStyle, commonStyles } from '../styles';
import { OvalButton } from '../components/OvalButton';
import DarkCrypto from '../shared/rn_crypto-client';
import useUserStore from '../store/userStore';
import { storage } from '../utils/storage';
import { API_BASE_URL } from '../config/constants';
import { initWebSocket, startHeartbeat, startStatusPolling, startUserStatusPolling } from '../shared/rn_core';

export default function LoginScreen({ navigation }) {
  const [mnemonic, setMnemonic] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const { setAddress, setAuthenticated } = useUserStore();

  const handleLogin = async () => {
    if (!mnemonic.trim()) {
      Alert.alert('Error', 'Enter your mnemonic phrase');
      return;
    }
    if (remember && !password.trim()) {
      Alert.alert('Error', 'Please enter an encryption password to remember your wallet');
      return;
    }

    setLoading(true);
    try {
      const trimmedMnemonic = mnemonic.trim();
      console.log('[Login] step 1: deriveKeyPair start');
      const keys = await DarkCrypto.deriveKeyPair(trimmedMnemonic);
      console.log('[Login] step 1: deriveKeyPair OK');
      const { address, compressedPubKey, signPrivateKey } = keys;

      console.log('[Login] step 2: fetching nonce');
      const nonceRes = await fetch(`${API_BASE_URL}/nonce`);
      if (!nonceRes.ok) throw new Error('Could not get nonce from server');
      const nonceData = await nonceRes.json();
      const nonce = nonceData.nonce;
      console.log('[Login] step 2: nonce OK');

      console.log('[Login] step 3: signData start');
      const signatureArray = await DarkCrypto.signData(signPrivateKey, nonce);
      console.log('[Login] step 3: signData OK');
      const signatureHex = Array.from(new Uint8Array(signatureArray))
        .map(b => b.toString(16).padStart(2, '0')).join('');
      console.log('[Login] step 4: signatureHex OK');
      const pubkeyB64 = DarkCrypto._toBase64(compressedPubKey);
      console.log('[Login] step 5: pubkeyB64 OK');

      const loginRes = await fetch(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, public_key: pubkeyB64, signature: signatureHex, nonce })
      });
      const loginData = await loginRes.json();

      if (loginRes.ok) {
        const serverNonce = loginData.nonce;
        if (serverNonce) {
          await storage.setItem('nonce', serverNonce);
        } else {
          await storage.setItem('nonce', nonce);
        }

        await storage.setItem('mnemonic', trimmedMnemonic);
        await storage.setItem('userAddress', address);
        setAddress(address);
        setAuthenticated(true);

        if (remember && password) {
          const { encryptMnemonic, saveEncryptedMnemonic } = await import('../utils/secureStorage');
          const encrypted = await encryptMnemonic(trimmedMnemonic, password);
          await saveEncryptedMnemonic(encrypted);
        }

        await initWebSocket();
        startHeartbeat();
        startStatusPolling();
        startUserStatusPolling();

        navigation.replace('Main');
      } else {
        Alert.alert('Login failed', loginData.error || 'Invalid credentials');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={localStyles.container}>
      <BlurView intensity={20} tint="dark" style={[localStyles.card, glassStyle]}>
        <Text style={localStyles.title}>Login</Text>
        <TextInput
          style={[commonStyles.input, localStyles.mnemonicInput]}
          placeholder="Enter your 24-word mnemonic"
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={4}
          value={mnemonic}
          onChangeText={setMnemonic}
          autoCapitalize="none"
        />
        <TextInput
          style={commonStyles.input}
          placeholder="Encryption password (required if remembering)"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <View style={localStyles.switchRow}>
          <Switch
            value={remember}
            onValueChange={setRemember}
            trackColor={{ false: '#2a2a2a', true: colors.accent }}
            thumbColor={remember ? '#fff' : '#f4f3f4'}
          />
          <Text style={localStyles.switchLabel}>Remember me (encrypt wallet locally)</Text>
        </View>
        <OvalButton
          title="Login"
          primary
          loading={loading}
          onPress={handleLogin}
          style={localStyles.fullWidth}
        />
      </BlurView>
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
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    padding: spacing.xxl,
    ...glassStyle,
  },
  title: {
    fontSize: typography.fontSize.huge,
    fontWeight: typography.fontWeight.bold,
    color: colors.textMain,
    marginBottom: spacing.xxxl,
    textAlign: 'center',
  },
  mnemonicInput: {
    minHeight: 80,
    textAlignVertical: 'top',
    borderRadius: spacing.borderRadiusSmall,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xl,
    gap: spacing.md,
  },
  switchLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.md,
    flexShrink: 1,
  },
  fullWidth: {
    width: '100%',
  },
});