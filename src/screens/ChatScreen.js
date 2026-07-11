// src/screens/ChatScreen.js
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { commonStyles, colors, spacing, typography, glassStyle } from '../styles';
import useChatStore from '../store/chatStore';
import useUserStore from '../store/userStore';
import { getContacts } from '../api';
import QRScannerModal from '../components/QRScannerModal';
import { isValidAddress } from '../utils/QRManager';
import { clearMessageCache } from '../shared/rn_core';
import { API_BASE_URL } from '../config/constants';

export default function ChatScreen() {
  const { conversations, loadConversations, loading } = useChatStore();
  const { address: myAddress } = useUserStore();
  const navigation = useNavigation();
  const route = useRoute();
  const [refreshing, setRefreshing] = useState(false);

  const [newChatVisible, setNewChatVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [manualAddress, setManualAddress] = useState('');
  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadConversations();
    }, [])
  );

  const shareContactHandled = useRef(false);

  useEffect(() => {
    if (route.params?.shareContact && !shareContactHandled.current) {
      shareContactHandled.current = true;
      const { address, name } = route.params.shareContact;
      navigation.navigate('ChatDetail', {
        address,
        name: name || address.slice(0, 10),
        isGroup: false,
        sendContact: true,
      });
      navigation.setParams({ shareContact: undefined });
    }
  }, [route.params]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadConversations();
    setRefreshing(false);
  };

  const openChat = (item) => {
    navigation.navigate('ChatDetail', {
      address: item.address,
      name: item.name,
      isGroup: item.is_group,
    });
  };

  const openNewChatModal = async () => {
    setNewChatVisible(true);
    setManualAddress('');
    setContactsLoading(true);
    try {
      const data = await getContacts();
      setContacts(data.contacts || []);
    } catch (e) {
      setContacts([]);
    } finally {
      setContactsLoading(false);
    }
  };

  const startChatWith = (address, name) => {
    if (!isValidAddress(address)) {
      Alert.alert('Error', 'Invalid address (must be 64 hex characters)');
      return;
    }
    if (address === myAddress) {
      Alert.alert('Error', 'You cannot start a chat with yourself');
      return;
    }
    setNewChatVisible(false);
    navigation.navigate('ChatDetail', {
      address,
      name: name || address.slice(0, 10) + '…',
      isGroup: false,
    });
  };

  const handleScanForNewChat = (scannedAddress) => {
    setScannerVisible(false);
    startChatWith(scannedAddress, null);
  };

  const handleDeleteConversation = (item) => {
    Alert.alert(
      'Delete Conversation',
      `Delete chat with "${item.name || item.address.slice(0,10)}"? All messages will be lost.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await fetch(`${API_BASE_URL}/clear_conversation`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_with: item.address }),
              });
              if (!res.ok) throw new Error('Failed to delete');
              await loadConversations();
              clearMessageCache(item.address);
            } catch (e) {
              Alert.alert('Error', e.message || 'Failed to delete');
            }
          },
        },
      ]
    );
  };

  const uniqueConversations = React.useMemo(() => {
    const seen = new Set();
    return conversations
      .filter(item => {
        if (seen.has(item.address)) return false;
        seen.add(item.address);
        return true;
      })
      .sort((a, b) => {
        const unreadDiff = (b.unread_count || 0) - (a.unread_count || 0);
        if (unreadDiff !== 0) return unreadDiff;
        return (b.last_time || 0) - (a.last_time || 0);
      });
  }, [conversations]);

  const renderItem = ({ item }) => {
    const isGroup = !!item.is_group;
    const displayName = item.name || (isGroup ? 'Group' : item.address.slice(0, 10));
    const initials = displayName.slice(0, 2).toUpperCase();
    const unreadCount = item.unread_count || 0;
    const hasUnread = unreadCount > 0;

    return (
      <TouchableOpacity
        style={[
          styles.item,
          hasUnread && styles.itemUnread,
        ]}
        onPress={() => openChat(item)}
        onLongPress={() => handleDeleteConversation(item)}
        activeOpacity={0.7}
      >
        <View style={[commonStyles.avatar, styles.avatarLarge]}>
          <Text style={[commonStyles.avatarText, styles.avatarTextLarge]}>{initials}</Text>
          {isGroup && (
            <View style={styles.groupBadge}>
              <Text style={styles.groupBadgeText}>G</Text>
            </View>
          )}
          {item.status === 'online' && !isGroup && (
            <View style={styles.onlineIndicator} />
          )}
        </View>
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, hasUnread && styles.nameUnread]} numberOfLines={1}>
              {displayName}
            </Text>
            {item.last_time && (
              <Text style={[styles.time, hasUnread && styles.timeUnread]}>
                {new Date(item.last_time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            )}
          </View>
          <Text style={[styles.preview, hasUnread && styles.previewUnread]} numberOfLines={1}>
            {item.last_preview || 'No messages'}
          </Text>
        </View>
        <View style={styles.rightContainer}>
          {unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderContactOption = ({ item }) => (
    <TouchableOpacity
      style={styles.contactOption}
      onPress={() => startChatWith(item.address, item.name)}
      activeOpacity={0.7}
    >
      <View style={[commonStyles.avatar, styles.contactAvatar]}>
        <Text style={commonStyles.avatarText}>
          {(item.name || item.address).slice(0, 2).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{item.name || item.address.slice(0, 10)}</Text>
        <Text style={styles.preview}>{item.address.slice(0, 16)}…</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );

  if (loading && !refreshing) {
    return (
      <View style={commonStyles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={commonStyles.container}>
      <View style={commonStyles.header}>
        <Text style={commonStyles.headerTitle}>Chats</Text>
        <TouchableOpacity style={styles.newChatBtn} onPress={openNewChatModal}>
          <Ionicons name="add" size={26} color={colors.white} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={uniqueConversations}
        keyExtractor={(item) => item.address}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
        }
        ListEmptyComponent={
          <View style={commonStyles.emptyContainer}>
            <Ionicons name="chatbubbles-outline" size={64} color="#444" style={commonStyles.emptyIcon} />
            <Text style={commonStyles.empty}>No conversations</Text>
            <Text style={commonStyles.emptySub}>Tap + to start a new chat</Text>
          </View>
        }
        contentContainerStyle={uniqueConversations.length === 0 ? commonStyles.centered : styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <Modal
        visible={newChatVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setNewChatVisible(false)}
      >
        <View style={commonStyles.modalOverlay}>
          <BlurView intensity={30} tint="dark" style={[styles.modalCard, glassStyle]}>
            <View style={commonStyles.modalHeader}>
              <Text style={commonStyles.modalTitle}>Start New Chat</Text>
              <TouchableOpacity onPress={() => setNewChatVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={26} color={colors.textMain} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.scanBtn} onPress={() => setScannerVisible(true)}>
              <Ionicons name="qr-code-outline" size={20} color={colors.white} />
              <Text style={styles.scanBtnText}>Scan QR Code</Text>
            </TouchableOpacity>

            <Text style={commonStyles.label}>Select from contacts</Text>
            {contactsLoading ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.md }} />
            ) : (
              <FlatList
                data={contacts}
                keyExtractor={(item) => item.address}
                renderItem={renderContactOption}
                style={styles.contactsList}
                ListEmptyComponent={
                  <View style={commonStyles.emptyContainer}>
                    <Ionicons name="people-outline" size={32} color="#555" />
                    <Text style={commonStyles.emptySub}>No contacts yet</Text>
                  </View>
                }
                showsVerticalScrollIndicator={false}
              />
            )}

            <Text style={commonStyles.label}>Or enter address</Text>
            <View style={styles.manualRow}>
              <TextInput
                style={styles.manualInput}
                placeholder="64-character hex address"
                placeholderTextColor={colors.textMuted}
                value={manualAddress}
                onChangeText={setManualAddress}
                autoCapitalize="none"
                maxLength={64}
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[
                  styles.startBtn,
                  !manualAddress.trim() && styles.startBtnDisabled,
                ]}
                onPress={() => startChatWith(manualAddress.trim(), null)}
                disabled={!manualAddress.trim()}
              >
                <Text style={styles.startBtnText}>Start</Text>
              </TouchableOpacity>
            </View>
          </BlurView>
        </View>
      </Modal>

      <QRScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScan={handleScanForNewChat}
        title="Scan QR to start chat"
      />
    </View>
  );
}

// Локальные стили – только уникальные для этого экрана
const styles = StyleSheet.create({
  newChatBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  item: {
    flexDirection: 'row',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  itemUnread: {
    backgroundColor: colors.accentBg,
  },
  avatarLarge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    marginRight: spacing.lg,
  },
  avatarTextLarge: {
    fontSize: typography.fontSize.xl,
  },
  groupBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#2a2a2a',
    borderRadius: spacing.borderRadiusMini,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderWidth: 2,
    borderColor: colors.bgPrimary,
    minWidth: 20,
    alignItems: 'center',
  },
  groupBadgeText: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.bold,
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.bgPrimary,
  },
  info: {
    flex: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  name: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.medium,
    flex: 1,
    marginRight: spacing.sm,
  },
  nameUnread: {
    fontWeight: typography.fontWeight.bold,
    color: colors.white,
  },
  time: {
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
  },
  timeUnread: {
    color: colors.accent,
    fontWeight: typography.fontWeight.semibold,
  },
  preview: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  previewUnread: {
    color: 'rgba(255,255,255,0.7)',
    fontWeight: typography.fontWeight.medium,
  },
  rightContainer: {
    alignItems: 'flex-end',
    marginLeft: spacing.sm,
    minWidth: 24,
  },
  unreadBadge: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minWidth: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.bold,
  },
  // Модальные стили (уникальные)
  modalCard: {
    maxHeight: '85%',
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    borderTopLeftRadius: spacing.borderRadius,
    borderTopRightRadius: spacing.borderRadius,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: spacing.borderRadiusFull,
    paddingVertical: spacing.lg,
    marginBottom: spacing.xl,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  scanBtnText: {
    color: colors.white,
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.base,
  },
  contactsList: {
    maxHeight: 200,
    marginBottom: spacing.lg,
  },
  contactOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  contactAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: spacing.md,
  },
  manualRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  manualInput: {
    flex: 1,
    backgroundColor: colors.bgDark,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: spacing.borderRadiusFull,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.textMain,
    fontFamily: 'monospace',
    fontSize: typography.fontSize.sm,
  },
  startBtn: {
    backgroundColor: colors.accent,
    borderRadius: spacing.borderRadiusFull,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 70,
  },
  startBtnDisabled: {
    backgroundColor: 'rgba(108, 92, 231, 0.3)',
  },
  startBtnText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.md,
  },
});