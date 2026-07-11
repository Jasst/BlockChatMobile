// src/screens/ContactsScreen.js
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { colors, spacing, typography, commonStyles, glassStyle } from '../styles';
import { GlassCard } from '../components/GlassCard';
import { OvalButton } from '../components/OvalButton';
import { getContacts, addContact, deleteContact, editContact } from '../api';
import QRScannerModal from '../components/QRScannerModal';
import { isValidAddress } from '../utils/QRManager';

export default function ContactsScreen() {
  const navigation = useNavigation();
  const [contacts, setContacts] = useState([]);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [adding, setAdding] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadContacts();
    }, [])
  );

  const loadContacts = async () => {
    setLoading(true);
    try {
      const data = await getContacts();
      const sorted = (data.contacts || []).sort((a, b) =>
        (a.name || '').localeCompare(b.name || '')
      );
      setContacts(sorted);
    } catch (e) {
      Alert.alert('Error', 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  };

  // ===== ДОБАВЛЕНИЕ =====
  const handleAdd = async () => {
    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    if (!trimmedName || !trimmedAddress) {
      Alert.alert('Error', 'Fill all fields');
      return;
    }
    if (!isValidAddress(trimmedAddress)) {
      Alert.alert('Error', 'Invalid address (must be 64 hex characters)');
      return;
    }
    if (contacts.some(c => c.address === trimmedAddress)) {
      Alert.alert('Error', 'Contact with this address already exists');
      return;
    }
    setAdding(true);
    try {
      await addContact(trimmedName, trimmedAddress);
      setName('');
      setAddress('');
      await loadContacts();
      Alert.alert('Success', 'Contact added');
    } catch (e) {
      Alert.alert('Error', e.message || 'Failed to add contact');
    } finally {
      setAdding(false);
    }
  };

  // ===== УДАЛЕНИЕ =====
  const handleDelete = (contactAddress, contactName) => {
    Alert.alert(
      'Delete Contact',
      `Are you sure you want to delete "${contactName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteContact(contactAddress);
              await loadContacts();
            } catch (e) {
              Alert.alert('Error', e.message || 'Failed to delete contact');
            }
          },
        },
      ]
    );
  };

  // ===== РЕДАКТИРОВАНИЕ =====
  const handleEdit = (contact) => {
    Alert.prompt(
      'Edit Contact',
      'Enter new name',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: async (newName) => {
            const trimmed = newName?.trim();
            if (!trimmed) {
              Alert.alert('Error', 'Name cannot be empty');
              return;
            }
            if (trimmed === contact.name) return;
            try {
              await editContact(contact.address, trimmed);
              await loadContacts();
              Alert.alert('Success', 'Contact updated');
            } catch (e) {
              Alert.alert('Error', e.message || 'Failed to update');
            }
          },
        },
      ],
      'plain-text',
      contact.name
    );
  };

  // ===== КОПИРОВАНИЕ АДРЕСА =====
  const handleCopyAddress = async (address) => {
    await Clipboard.setStringAsync(address);
    Alert.alert('Copied', 'Address copied to clipboard');
  };

  // ===== ВСТАВКА ИЗ БУФЕРА =====
  const handlePasteAddress = async () => {
    const text = await Clipboard.getStringAsync();
    if (text && isValidAddress(text.trim())) {
      setAddress(text.trim());
    } else {
      Alert.alert('Invalid address', 'Clipboard does not contain a valid address');
    }
  };

  // ===== ОТПРАВКА КОНТАКТА (ВИЗИТКИ) =====
  const handleShareContact = (contact) => {
    navigation.navigate('Chat', {
      shareContact: { address: contact.address, name: contact.name },
    });
  };

  // ===== ПЕРЕХОД В ЧАТ =====
  const handlePressContact = (contact) => {
    navigation.navigate('ChatDetail', {
      address: contact.address,
      name: contact.name,
      isGroup: false,
    });
  };

  // ===== SCAN QR =====
  const handleScan = (scannedAddress) => {
    setAddress(scannedAddress);
    if (!name.trim()) {
      setName('Contact_' + scannedAddress.slice(0, 8));
    }
    setScannerVisible(false);
  };

  // ===== РЕНДЕР ЭЛЕМЕНТА =====
  const renderItem = ({ item }) => {
    const initials = (item.name || item.address).slice(0, 2).toUpperCase();

    return (
      <TouchableOpacity
        style={localStyles.item}
        activeOpacity={0.7}
        onPress={() => handlePressContact(item)}
        onLongPress={() => handleDelete(item.address, item.name)}
      >
        <View style={[commonStyles.avatar, localStyles.avatar]}>
          <Text style={commonStyles.avatarText}>{initials}</Text>
        </View>
        <View style={localStyles.itemInfo}>
          <Text style={localStyles.name} numberOfLines={1}>{item.name}</Text>
          <TouchableOpacity
            onPress={() => handleCopyAddress(item.address)}
            style={localStyles.addressRow}
          >
            <Text style={localStyles.address} numberOfLines={1}>
              {item.address.slice(0, 12)}…{item.address.slice(-4)}
            </Text>
            <Ionicons name="copy-outline" size={14} color={colors.textMuted} style={localStyles.copyIcon} />
          </TouchableOpacity>
        </View>
        <View style={localStyles.actions}>
          <TouchableOpacity
            onPress={() => handleEdit(item)}
            style={localStyles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleShareContact(item)}
            style={localStyles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="share-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleDelete(item.address, item.name)}
            style={localStyles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => (
    <View style={commonStyles.emptyContainer}>
      <Ionicons name="people-outline" size={64} color="#444" />
      <Text style={commonStyles.empty}>No contacts yet</Text>
      <Text style={commonStyles.emptySub}>Add a contact to start chatting</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={localStyles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={commonStyles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={commonStyles.header}>
        <Text style={commonStyles.headerTitle}>Contacts</Text>
        <OvalButton
          title="Scan QR"
          onPress={() => setScannerVisible(true)}
          icon={<Ionicons name="qr-code-outline" size={16} color="#fff" />}
        />
      </View>

      <GlassCard style={localStyles.formCard}>
        <TextInput
          style={commonStyles.input}
          placeholder="Contact name"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          maxLength={50}
        />
        <View style={localStyles.addressRowWithPaste}>
          <TextInput
            style={[commonStyles.input, localStyles.addressInput]}
            placeholder="Address (64 hex chars)"
            placeholderTextColor={colors.textMuted}
            value={address}
            onChangeText={setAddress}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={64}
          />
          <TouchableOpacity style={localStyles.pasteBtn} onPress={handlePasteAddress}>
            <Ionicons name="clipboard-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        <OvalButton
          title={adding ? 'Adding...' : 'Add Contact'}
          primary
          loading={adding}
          onPress={handleAdd}
          style={localStyles.fullWidth}
          disabled={adding || !name.trim() || !address.trim()}
        />
      </GlassCard>

      <FlatList
        data={contacts}
        keyExtractor={(item) => item.address}
        renderItem={renderItem}
        ListEmptyComponent={renderEmpty}
        style={localStyles.list}
        contentContainerStyle={contacts.length === 0 ? localStyles.emptyContent : localStyles.listContent}
        showsVerticalScrollIndicator={false}
        refreshing={loading}
        onRefresh={loadContacts}
      />

      <QRScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScan={handleScan}
        title="Scan Contact QR"
      />
    </KeyboardAvoidingView>
  );
}

// ===== ЛОКАЛЬНЫЕ СТИЛИ (только уникальные) =====
const localStyles = StyleSheet.create({
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
  },
  formCard: {
    marginBottom: spacing.lg,
    padding: spacing.lg,
  },
  addressRowWithPaste: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  addressInput: {
    flex: 1,
    marginBottom: 0,
    marginRight: spacing.sm,
  },
  pasteBtn: {
    padding: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    backgroundColor: colors.bgDark,
  },
  fullWidth: {
    width: '100%',
    marginTop: spacing.xs,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  emptyContent: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  avatar: {
    marginRight: spacing.md,
  },
  itemInfo: {
    flex: 1,
  },
  name: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.medium,
    marginBottom: spacing.xs,
  },
  address: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    fontFamily: 'monospace',
    marginRight: spacing.xs,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  copyIcon: {
    marginLeft: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionBtn: {
    padding: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    marginLeft: spacing.xs,
  },
});