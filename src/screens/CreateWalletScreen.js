// src/screens/CreateWalletScreen.js
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  Switch,
  ScrollView,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { colors, spacing, typography, glassStyle, commonStyles } from '../styles';
import { OvalButton } from '../components/OvalButton';
import DarkCrypto from '../shared/rn_crypto-client';
import useUserStore from '../store/userStore';
import { storage } from '../utils/storage';
import { API_BASE_URL } from '../config/constants';
import { initWebSocket, startHeartbeat, startStatusPolling, startUserStatusPolling } from '../shared/rn_core';

export default function CreateWalletScreen({ navigation }) {
  const [mnemonic, setMnemonic] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saveLocally, setSaveLocally] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const { setAddress, setAuthenticated } = useUserStore();

  const generateWallet = async () => {
    if (saveLocally) {
      if (!password.trim() || password.length < 4) {
        Alert.alert('Error', 'Password must be at least 4 characters');
        return;
      }
      if (password !== confirmPassword) {
        Alert.alert('Error', 'Passwords do not match');
        return;
      }
    }

    setLoading(true);
    try {
      const newMnemonic = await DarkCrypto.generateMnemonic();
      const keys = await DarkCrypto.deriveKeyPair(newMnemonic);
      const { address, compressedPubKey } = keys;

      const pubkeyB64 = DarkCrypto._toBase64(compressedPubKey);
      const registerRes = await fetch(`${API_BASE_URL}/create_wallet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, public_key: pubkeyB64 })
      });
      const registerData = await registerRes.json();

      if (!registerRes.ok) {
        throw new Error(registerData.error || 'Registration failed');
      }

      // ✅ БЕЗОПАСНОСТЬ: НЕ сохраняем мнемонику в открытом виде!
      // await storage.setItem('mnemonic', newMnemonic);   // УДАЛЕНО

      await storage.setItem('userAddress', address);
      setAddress(address);
      setAuthenticated(true);
      setMnemonic(newMnemonic); // только для отображения на экране (пока пользователь не закрыл)

      if (registerData.nonce) {
        await storage.setItem('nonce', registerData.nonce);
      } else {
        try {
          const nonceRes = await fetch(`${API_BASE_URL}/nonce`);
          if (nonceRes.ok) {
            const nonceData = await nonceRes.json();
            await storage.setItem('nonce', nonceData.nonce);
          }
        } catch (e) {
          console.warn('Nonce fetch failed:', e);
        }
      }

      if (saveLocally && password) {
        try {
          const { encryptMnemonic, saveEncryptedMnemonic } = await import('../utils/secureStorage');
          const encrypted = await encryptMnemonic(newMnemonic, password);
          if (encrypted) await saveEncryptedMnemonic(encrypted);
        } catch (encryptError) {
          console.error('Encryption error:', encryptError);
          Alert.alert('Warning', 'Failed to encrypt mnemonic. You will need to enter it manually next time.');
        }
      }

      Alert.alert(
        'Wallet created',
        `Your address: ${address}\n\nSave your mnemonic safely!`,
        [{ text: 'OK' }]
      );

      await initWebSocket();
      startHeartbeat();
      startStatusPolling();
      startUserStatusPolling();

      navigation.replace('Main');
    } catch (error) {
      console.error('Create wallet error:', error);
      Alert.alert('Error', error.message || 'Failed to create wallet');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={commonStyles.container} contentContainerStyle={localStyles.content}>
      <BlurView intensity={20} tint="dark" style={[localStyles.card, glassStyle]}>
        <Text style={localStyles.title}>Create New Wallet</Text>
        <Text style={localStyles.subtitle}>Generate a new 24-word recovery phrase</Text>

        {mnemonic && (
          <View style={localStyles.mnemonicBox}>
            <Text style={localStyles.mnemonicText}>{mnemonic}</Text>
          </View>
        )}

        <View style={localStyles.switchRow}>
          <Switch
            value={saveLocally}
            onValueChange={setSaveLocally}
            trackColor={{ false: '#2a2a2a', true: colors.accent }}
            thumbColor={saveLocally ? '#fff' : '#f4f3f4'}
          />
          <Text style={localStyles.switchLabel}>Save locally (with password)</Text>
        </View>

        {saveLocally && (
          <>
            <TextInput
              style={commonStyles.input}
              placeholder="Encryption password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <TextInput
              style={commonStyles.input}
              placeholder="Confirm password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          </>
        )}

        <OvalButton
          title="Generate Wallet"
          primary
          loading={loading}
          onPress={generateWallet}
          style={localStyles.fullWidth}
        />
      </BlurView>
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  content: {
    flexGrow: 1,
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
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: typography.fontSize.lg,
    color: colors.textMuted,
    marginBottom: spacing.xl,
    textAlign: 'center',
  },
  mnemonicBox: {
    backgroundColor: colors.bgDark,
    padding: spacing.lg,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  mnemonicText: {
    color: colors.textMain,
    fontSize: typography.fontSize.md,
    textAlign: 'center',
    fontFamily: 'monospace',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  switchLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.md,
    flexShrink: 1,
  },
  fullWidth: {
    width: '100%',
    marginTop: spacing.sm,
  },
});