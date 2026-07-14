// src/screens/ProfileScreen.js
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import useUserStore from '../store/userStore';
import { storage } from '../utils/storage';
import QRCodeDisplay from '../components/QRCodeDisplay';
import * as Notifications from 'expo-notifications';
import { GlassCard } from '../components/GlassCard';
import { OvalButton } from '../components/OvalButton';
import { GlassModal } from '../components/GlassModal';
import { colors, spacing, typography, commonStyles } from '../styles';
import { decryptMnemonic } from '../utils/secureStorage';

export default function ProfileScreen() {
  const { address, logout, encryptedMnemonic } = useUserStore();
  const [mnemonic, setMnemonic] = useState('');
  const [showMnemonic, setShowMnemonic] = useState(false);
  const [mnemonicModalVisible, setMnemonicModalVisible] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [passwordPromptVisible, setPasswordPromptVisible] = useState(false);
  const [decryptLoading, setDecryptLoading] = useState(false);

  const copyAddress = () => {
    if (address) {
      Alert.alert('Copied', address.slice(0, 16) + '…');
    }
  };

  const requestNotifications = async () => {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === 'granted') {
      Alert.alert('Notifications enabled');
    } else {
      Alert.alert('Permission denied');
    }
  };

  // ✅ БЕЗОПАСНОСТЬ: требуется ввод пароля для расшифровки
  const handleRevealMnemonic = () => {
    if (!encryptedMnemonic) {
      Alert.alert('Error', 'No encrypted wallet found. Please log in again.');
      return;
    }
    setPasswordPromptVisible(true);
    setUnlockPassword('');
  };

  const handleDecryptMnemonic = async () => {
    if (!unlockPassword.trim()) {
      Alert.alert('Error', 'Please enter your encryption password');
      return;
    }
    setDecryptLoading(true);
    try {
      const decrypted = await decryptMnemonic(encryptedMnemonic, unlockPassword);
      if (decrypted) {
        setMnemonic(decrypted);
        setShowMnemonic(true);
        setMnemonicModalVisible(true);
        setPasswordPromptVisible(false);
        setUnlockPassword('');
      } else {
        Alert.alert('Error', 'Wrong password');
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to decrypt mnemonic');
    } finally {
      setDecryptLoading(false);
    }
  };

  const downloadQR = () => {
    Alert.alert('Download QR', 'Function not implemented in this demo');
  };

  const shareQR = () => {
    Alert.alert('Share QR', 'Function not implemented in this demo');
  };

  return (
    <ScrollView style={commonStyles.container}>
      <GlassCard style={localStyles.card}>
        <Text style={commonStyles.label}>Your Address</Text>
        <View style={localStyles.addressRow}>
          <Text style={localStyles.address}>{address || 'Not set'}</Text>
          <TouchableOpacity onPress={copyAddress} style={localStyles.iconBtn}>
            <Ionicons name="copy-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
        </View>
        <View style={localStyles.qrContainer}>
          <QRCodeDisplay value={address} size={150} />
          <View style={localStyles.qrActions}>
            <OvalButton title="Download" onPress={downloadQR} />
            <OvalButton title="Share" onPress={shareQR} />
          </View>
        </View>
      </GlassCard>

      <GlassCard style={localStyles.card}>
        <Text style={commonStyles.label}>Recovery Phrase</Text>
        <OvalButton
          title="🔐 Export Mnemonic"
          primary
          onPress={handleRevealMnemonic}
          style={localStyles.fullWidth}
        />
      </GlassCard>

      <GlassCard style={localStyles.card}>
        <OvalButton
          title="🔔 Enable Notifications"
          onPress={requestNotifications}
          style={localStyles.fullWidth}
        />
        <OvalButton
          title="🚪 Logout"
          onPress={() => {
            Alert.alert('Logout', 'Are you sure?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Logout', style: 'destructive', onPress: logout },
            ]);
          }}
          style={[localStyles.fullWidth, localStyles.logoutBtn]}
        />
      </GlassCard>

      {/* Модалка для ввода пароля */}
      <GlassModal
        visible={passwordPromptVisible}
        onClose={() => setPasswordPromptVisible(false)}
        title="Enter Wallet Password"
      >
        <TextInput
          style={commonStyles.input}
          placeholder="Encryption password"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          value={unlockPassword}
          onChangeText={setUnlockPassword}
        />
        <OvalButton
          title={decryptLoading ? 'Decrypting…' : 'Reveal Mnemonic'}
          primary
          loading={decryptLoading}
          onPress={handleDecryptMnemonic}
          style={{ marginTop: spacing.md }}
        />
        <OvalButton
          title="Cancel"
          onPress={() => setPasswordPromptVisible(false)}
          style={{ marginTop: spacing.sm }}
        />
      </GlassModal>

      {/* Модалка показа мнемоники */}
      <GlassModal
        visible={mnemonicModalVisible}
        onClose={() => {
          setMnemonicModalVisible(false);
          setShowMnemonic(false);
          setMnemonic('');
        }}
        title="Your Mnemonic"
      >
        <Text style={localStyles.mnemonicText}>
          {showMnemonic ? mnemonic : '••••••••'}
        </Text>
        <OvalButton
          title="Close"
          onPress={() => {
            setMnemonicModalVisible(false);
            setShowMnemonic(false);
            setMnemonic('');
          }}
          style={{ marginTop: spacing.lg }}
        />
      </GlassModal>
    </ScrollView>
  );
}

const localStyles = StyleSheet.create({
  card: {
    marginBottom: spacing.xl,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  address: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    fontFamily: 'monospace',
    flex: 1,
  },
  iconBtn: {
    padding: spacing.sm,
  },
  qrContainer: {
    alignItems: 'center',
    marginVertical: spacing.md,
  },
  qrActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  fullWidth: {
    width: '100%',
  },
  logoutBtn: {
    marginTop: spacing.md,
    borderColor: colors.danger,
    borderWidth: 1,
  },
  mnemonicText: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    textAlign: 'center',
    paddingVertical: spacing.lg,
    fontFamily: 'monospace',
    backgroundColor: colors.bgDark,
    borderRadius: spacing.borderRadiusSmall,
    padding: spacing.lg,
  },
});