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
import { colors } from '../theme';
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
    // Переходим на экран чатов с параметром для отправки контакта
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
        style={styles.item}
        activeOpacity={0.7}
        onPress={() => handlePressContact(item)}
        onLongPress={() => handleDelete(item.address, item.name)}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.itemInfo}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          <TouchableOpacity
            onPress={() => handleCopyAddress(item.address)}
            style={styles.addressRow}
          >
            <Text style={styles.address} numberOfLines={1}>
              {item.address.slice(0, 12)}…{item.address.slice(-4)}
            </Text>
            <Ionicons name="copy-outline" size={14} color={colors.textMuted} style={styles.copyIcon} />
          </TouchableOpacity>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity
            onPress={() => handleEdit(item)}
            style={styles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleShareContact(item)}
            style={styles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="share-outline" size={20} color={colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleDelete(item.address, item.name)}
            style={styles.actionBtn}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="people-outline" size={64} color="#444" />
      <Text style={styles.empty}>No contacts yet</Text>
      <Text style={styles.emptySub}>Add a contact to start chatting</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Contacts</Text>
        <OvalButton
          title="Scan QR"
          onPress={() => setScannerVisible(true)}
          icon={<Ionicons name="qr-code-outline" size={16} color="#fff" />}
        />
      </View>

      <GlassCard style={styles.formCard}>
        <TextInput
          style={styles.input}
          placeholder="Contact name"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          maxLength={50}
        />
        <View style={styles.addressRow}>
          <TextInput
            style={[styles.input, styles.addressInput]}
            placeholder="Address (64 hex chars)"
            placeholderTextColor={colors.textMuted}
            value={address}
            onChangeText={setAddress}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={64}
          />
          <TouchableOpacity style={styles.pasteBtn} onPress={handlePasteAddress}>
            <Ionicons name="clipboard-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
        <OvalButton
          title={adding ? 'Adding...' : 'Add Contact'}
          primary
          loading={adding}
          onPress={handleAdd}
          style={styles.fullWidth}
          disabled={adding || !name.trim() || !address.trim()}
        />
      </GlassCard>

      <FlatList
        data={contacts}
        keyExtractor={(item) => item.address}
        renderItem={renderItem}
        ListEmptyComponent={renderEmpty}
        style={styles.list}
        contentContainerStyle={contacts.length === 0 ? styles.emptyContent : styles.listContent}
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    padding: 16,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    color: colors.textMain,
    fontSize: 28,
    fontWeight: 'bold',
  },
  formCard: {
    marginBottom: 16,
    padding: 16,
  },
  input: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: 50,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: colors.textMain,
    marginBottom: 12,
    fontSize: 14,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  addressInput: {
    flex: 1,
    marginBottom: 0,
    marginRight: 8,
  },
  pasteBtn: {
    padding: 10,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  fullWidth: {
    width: '100%',
    marginTop: 4,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 20,
  },
  emptyContent: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  itemInfo: {
    flex: 1,
  },
  name: {
    color: colors.textMain,
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 2,
  },
  address: {
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: 'monospace',
    marginRight: 4,
  },
  copyIcon: {
    marginLeft: 4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionBtn: {
    padding: 8,
    borderRadius: 20,
    marginLeft: 4,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 18,
    marginTop: 16,
  },
  emptySub: {
    color: '#666',
    fontSize: 14,
    marginTop: 8,
  },
});