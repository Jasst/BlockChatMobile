// src/screens/ChatDetailScreen.js
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
  Share,
  Keyboard,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { commonStyles, colors, spacing, typography, glassStyle } from '../styles'; // ← новый импорт
import useChatStore from '../store/chatStore';
import useUserStore from '../store/userStore';
import { getConversation, addContact } from '../api';
import { sendMessage as sendEncryptedMessage, uploadEncryptedFile } from '../shared/rn_actions';
import { processMessageDecryption, clearMessageCache, addMessageToCache, clearDecryptionCache, getCachedMessages } from '../shared/rn_core';
import DarkCrypto from '../shared/rn_crypto-client';
import { API_BASE_URL } from '../config/constants';
import { prepareFileForUpload } from '../utils/fileCompression';
import callManager from '../shared/CallManager';
import audioRecorder from '../utils/audioRecorder';

// ===================== Кэш расшифрованных изображений =====================
const decryptedImageCache = new Map();

async function decryptAndCacheImage(msg) {
  if (!msg.fileUrl || !msg.fileKey || !msg.fileIv) {
    console.log('[Image] Skip: missing fields', msg.id, { url: !!msg.fileUrl, key: !!msg.fileKey, iv: !!msg.fileIv });
    return null;
  }
  if (decryptedImageCache.has(msg.id)) return decryptedImageCache.get(msg.id);

  try {
    const fullUrl = msg.fileUrl.startsWith('http') ? msg.fileUrl : `${API_BASE_URL}${msg.fileUrl}`;
    const localPath = FileSystem.cacheDirectory + `enc_${msg.id}`;

    console.log('[Image] Downloading', msg.id, fullUrl);
    const { uri } = await FileSystem.downloadAsync(fullUrl, localPath);
    const encryptedB64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
    const encryptedBytes = DarkCrypto._fromBase64(encryptedB64);

    const keyBytes = DarkCrypto._fromBase64(msg.fileKey);
    const ivBytes = DarkCrypto._fromBase64(msg.fileIv);

    console.log('[Image] Decrypting', msg.id, { enc: encryptedBytes.length, key: keyBytes.length, iv: ivBytes.length });
    const decrypted = await DarkCrypto.decryptFile(encryptedBytes, keyBytes, ivBytes);
    const decryptedB64 = DarkCrypto.arrayBufferToBase64(decrypted);

    const mime = (msg.fileType && msg.fileType.startsWith('image/')) ? msg.fileType : 'image/jpeg';
    const dataUri = `data:${mime};base64,${decryptedB64}`;
    decryptedImageCache.set(msg.id, dataUri);

    FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    return dataUri;
  } catch (e) {
    console.error('[Image] Decrypt failed for', msg.id, e.message, e.stack);
    return null;
  }
}

// ===================== Превью изображения =====================
function MessageImage({ msg, onPress }) {
  const [uri, setUri] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    decryptAndCacheImage(msg).then((u) => {
      if (!alive) return;
      if (u) setUri(u);
      else setFailed(true);
    });
    return () => { alive = false; };
  }, [msg.fileUrl, msg.fileKey, msg.fileIv, msg.fileType]);

  if (failed) {
    return (
      <View style={localStyles.fileAttachment}>
        <Ionicons name="alert-circle-outline" size={18} color="#aaa" />
        <Text style={localStyles.fileName}>Failed to load image</Text>
      </View>
    );
  }
  if (!uri) {
    return (
      <View style={localStyles.imagePlaceholder}>
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }
  return (
    <TouchableOpacity onPress={() => onPress(uri)} activeOpacity={0.9}>
      <Image source={{ uri }} style={localStyles.messageImage} resizeMode="cover" />
    </TouchableOpacity>
  );
}

export default function ChatDetailScreen({ route, navigation }) {
  const { address, name, isGroup } = route.params;
  const {
    messages,
    setMessages,
    addMessage,
    updateMessage,
    removeMessage,
    setCurrentChat,
    updateConversationPreview
  } = useChatStore();
  const { address: myAddress } = useUserStore();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const flatListRef = useRef(null);
  const sendContactHandled = useRef(false);
  const [hasMore, setHasMore] = useState(true);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [lightboxUri, setLightboxUri] = useState(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  // Скрываем таб-бар
  useFocusEffect(
    useCallback(() => {
      const parent = navigation.getParent();
      if (parent) {
        parent.setOptions({ tabBarStyle: { display: 'none' } });
      }
      return () => {
        if (parent) {
          parent.setOptions({
            tabBarStyle: {
              position: 'absolute',
              bottom: 16,
              left: 16,
              right: 16,
              height: 70,
              borderRadius: 60,
              backgroundColor: 'transparent',
              borderTopWidth: 0,
              elevation: 0,
            },
          });
        }
      };
    }, [navigation])
  );

  // Клавиатура
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardHeight(e.endCoordinates.height)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // ===== НОВАЯ ФУНКЦИЯ ДЛЯ ЗАПИСИ =====
  const handleRecordPress = async () => {
    if (isRecording) {
      try {
        setIsRecording(false);
        const uri = await audioRecorder.stop();
        const file = {
          uri,
          type: 'audio/m4a',
          name: `voice_${Date.now()}.m4a`,
        };
        setAttachment(file);
        handleSend();
      } catch (error) {
        Alert.alert('Error', error.message);
      }
    } else {
      try {
        await audioRecorder.start();
        setIsRecording(true);
      } catch (error) {
        Alert.alert('Error', error.message);
      }
    }
  };

  // Устанавливаем текущий чат в store при входе и сбрасываем при выходе
  useEffect(() => {
    setCurrentChat({ address, name, isGroup });
    loadMessages();
    return () => {
      setCurrentChat(null);
    };
  }, [address]);

  const openLightbox = (uri) => {
    setLightboxUri(uri);
    setLightboxVisible(true);
  };

  const shareLightboxImage = async () => {
    if (!lightboxUri) return;
    try {
      await Share.share({ url: lightboxUri });
    } catch (e) {
      Alert.alert('Error', 'Could not share image');
    }
  };

  const handleAddToContacts = async () => {
    if (isGroup) return;
    try {
      const contactName = name && name !== address.slice(0, 10) + '…'
        ? name
        : 'Contact_' + address.slice(0, 8);
      await addContact(contactName, address);
      Alert.alert('Success', 'Contact added');
    } catch (e) {
      Alert.alert('Error', e.message || 'Failed to add contact');
    }
  };

  const handleClearConversation = () => {
    Alert.alert('Clear conversation', 'Delete all messages in this chat?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await fetch(`${API_BASE_URL}/clear_conversation`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_with: address }),
            });
            if (!res.ok) throw new Error('Failed');
            setMessages([]);
            clearMessageCache(address);
            updateConversationPreview(address, '');
          } catch (e) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  const handleCall = (video) => {
    callManager.makeCall(address, video, name);
  };

  useEffect(() => {
    navigation.setOptions({
      title: name || address.slice(0, 10),
      headerStyle: { backgroundColor: colors.bgPrimary, borderBottomWidth: 0 },
      headerTitleStyle: { color: colors.textMain },
      headerTintColor: colors.textMain,
      headerLeft: () => (
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginLeft: spacing.md }}>
          <Ionicons name="arrow-back" size={24} color={colors.textMain} />
        </TouchableOpacity>
      ),
      headerRight: () => (
        <View style={localStyles.headerActions}>
          {!isGroup && (
            <TouchableOpacity onPress={() => handleCall(false)} style={localStyles.headerBtn}>
              <Ionicons name="call-outline" size={22} color={colors.textMain} />
            </TouchableOpacity>
          )}
          {!isGroup && (
            <TouchableOpacity onPress={() => handleCall(true)} style={localStyles.headerBtn}>
              <Ionicons name="videocam-outline" size={22} color={colors.textMain} />
            </TouchableOpacity>
          )}
          {!isGroup && (
            <TouchableOpacity onPress={handleAddToContacts} style={localStyles.headerBtn}>
              <Ionicons name="person-add-outline" size={20} color={colors.textMain} />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handleClearConversation} style={localStyles.headerBtn}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [navigation, name, address, isGroup]);

  // ===== ОТПРАВКА КОНТАКТА (визитки) =====
  useEffect(() => {
    if (route.params?.sendContact && !sendContactHandled.current) {
      sendContactHandled.current = true;

      const contactName = route.params.name || address.slice(0, 10);
      const contactAddress = address;
      const messageText = `Контакт: ${contactName}\nАдрес: ${contactAddress}`;

      const sendContactMessage = async () => {
        if (sending) return;
        setSending(true);
        try {
          const result = await sendEncryptedMessage(
            address,
            messageText,
            null,
            isGroup,
            isGroup ? address.replace('group:', '') : null
          );
          const newMsg = {
            id: result.tx_id || Date.now(),
            sender: myAddress,
            content: messageText,
            timestamp: Date.now() / 1000,
            is_mine: true,
            status: 'sent',
          };
          addMessage(newMsg);
          updateConversationPreview(address, messageText.slice(0, 40));
          navigation.setParams({ sendContact: undefined });
        } catch (e) {
          Alert.alert('Error', 'Failed to send contact');
        } finally {
          setSending(false);
        }
      };

      setTimeout(sendContactMessage, 300);
    }
  }, [route.params?.sendContact]);

  const loadMessages = async (loadMore = false) => {
    if (loading) return;

    if (!loadMore) {
      const cached = getCachedMessages(address);
      if (cached.length > 0) {
        setMessages(cached);
        refreshMessages();
        return;
      }
    }

    setLoading(true);
    try {
      const currentMessages = useChatStore.getState().messages;
      const beforeId = loadMore && currentMessages.length > 0 ? currentMessages[0].id : null;
      const data = await getConversation(address, beforeId);
      const rawMessages = data.messages || [];

      const decryptedMessages = await Promise.all(
        rawMessages.map(async (msg) => {
          try {
            return await processMessageDecryption(msg);
          } catch (e) {
            return { ...msg, content: '🔒 Decrypt error', isDecrypted: false };
          }
        })
      );

      if (loadMore) {
        if (decryptedMessages.length === 0) {
          setHasMore(false);
        } else {
          setMessages((prev) => {
            const existingIds = new Set(prev.map(m => m.id));
            const newOnes = decryptedMessages.filter(m => !existingIds.has(m.id));
            return [...newOnes, ...prev];
          });
        }
      } else {
        setMessages(decryptedMessages);
        setHasMore(decryptedMessages.length >= 20);
        decryptedMessages.forEach(msg => addMessageToCache(address, msg));
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  };

  const refreshMessages = async () => {
    try {
      const data = await getConversation(address);
      const rawMessages = data.messages || [];

      const decryptedMessages = await Promise.all(
        rawMessages.map(async (msg) => {
          try {
            return await processMessageDecryption(msg);
          } catch (e) {
            return { ...msg, content: '🔒 Decrypt error', isDecrypted: false };
          }
        })
      );

      const currentIds = new Set(useChatStore.getState().messages.map(m => m.id));
      const hasNew = decryptedMessages.some(m => !currentIds.has(m.id));

      if (hasNew) {
        setMessages(decryptedMessages);
        decryptedMessages.forEach(msg => addMessageToCache(address, msg));
      }
    } catch (e) {
      // silent fail
    }
  };

  // Прокрутка вниз при новых сообщениях
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages.length]);

  const handleSend = async () => {
    const content = input.trim();
    if (!content && !attachment) {
      Alert.alert('Error', 'Enter a message or attach a file');
      return;
    }
    if (sending) return;

    setSending(true);
    const tempId = `temp_${Date.now()}`;
    const tempMsg = {
      id: tempId,
      sender: myAddress,
      content: content || '',
      timestamp: Date.now() / 1000,
      is_mine: true,
      status: 'sending',
    };
    if (attachment) {
      tempMsg.fileType = attachment.type;
      tempMsg.fileUrl = attachment.uri;
    }
    addMessage(tempMsg);
    setInput('');
    setAttachment(null);

    try {
      let fileToUpload = null;
      if (attachment) {
        fileToUpload = await prepareFileForUpload(attachment);
      }

      let fileAttachment = null;
      if (fileToUpload) {
        fileAttachment = await uploadEncryptedFile(fileToUpload);
      }

      const result = await sendEncryptedMessage(
        address,
        content,
        fileAttachment,
        isGroup,
        isGroup ? address.replace('group:', '') : null
      );

      updateMessage(tempId, {
        id: result.tx_id || tempId,
        status: 'sent',
        fileUrl: fileAttachment?.url || fileToUpload?.uri || attachment?.uri,
        fileKey: fileAttachment?.key,
        fileIv: fileAttachment?.iv,
        fileType: fileAttachment?.type || fileToUpload?.type || attachment?.type,
      });

      updateConversationPreview(address, content.slice(0, 40) || '📎 File');
    } catch (e) {
      console.error('Send error:', e);
      removeMessage(tempId);
      Alert.alert('Error', e.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = (msg) => {
    if (msg.status === 'sending') {
      Alert.alert('Error', 'Cannot delete message while sending');
      return;
    }
    if (!msg.is_mine) {
      Alert.alert('Failed', 'You can only delete your own messages');
      return;
    }

    Alert.alert(
      'Delete Message',
      'Are you sure you want to delete this message?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await fetch(`${API_BASE_URL}/delete_message`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message_id: msg.id }),
              });

              if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(errorData.error || 'Failed to delete');
              }

              setMessages(prev => prev.filter(m => m.id !== msg.id));
              clearMessageCache(address);
              await loadMessages();
            } catch (e) {
              Alert.alert('Error', e.message || 'Failed to delete message');
            }
          },
        },
      ]
    );
  };

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.7,
      });
      if (!result.canceled && result.assets?.length > 0) {
        const asset = result.assets[0];
        setAttachment({
          uri: asset.uri,
          type: asset.mimeType || 'image/jpeg',
          name: asset.fileName || 'image.jpg',
        });
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets?.length > 0) {
        const file = result.assets[0];
        setAttachment({
          uri: file.uri,
          type: file.mimeType || 'application/octet-stream',
          name: file.name || 'file',
        });
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to pick file');
    }
  };

  const renderItem = ({ item, index }) => {
    const isMine = item.is_mine;
    const showSender = isGroup && !isMine && item.sender;
    const senderName = showSender ? (item.sender_name || item.sender.slice(0, 10)) : null;
    const isImage = item.fileType && item.fileType.startsWith('image/');
    const isAudio = item.fileType && item.fileType.startsWith('audio/');

    const showDateDivider = index === 0 ||
      new Date(messages[index - 1]?.timestamp * 1000).toDateString() !==
      new Date(item.timestamp * 1000).toDateString();

    let statusIcon = null;
    if (isMine) {
      if (item.status === 'sending') {
        statusIcon = <ActivityIndicator size="small" color="rgba(255,255,255,0.5)" style={{ marginLeft: spacing.xs }} />;
      } else if (item.status === 'sent') {
        statusIcon = <Text style={localStyles.statusIcon}>✓</Text>;
      } else if (item.status === 'delivered') {
        statusIcon = <Text style={localStyles.statusIcon}>✓✓</Text>;
      } else if (item.status === 'read') {
        statusIcon = <Text style={[localStyles.statusIcon, localStyles.statusRead]}>✓✓</Text>;
      }
    }

    const timeStr = item.timestamp
      ? new Date(item.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '';

    return (
      <>
        {showDateDivider && (
          <View style={localStyles.dateDivider}>
            <Text style={localStyles.dateText}>
              {new Date(item.timestamp * 1000).toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'long',
                year: new Date(item.timestamp * 1000).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
              })}
            </Text>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={0.7}
          onLongPress={() => handleDeleteMessage(item)}
          style={[
            localStyles.messageRow,
            isMine ? localStyles.myMessage : localStyles.otherMessage,
            item.status === 'sending' && localStyles.sendingMessage,
          ]}
        >
          {showSender && (
            <Text style={localStyles.senderName}>{senderName}</Text>
          )}

          {item.fileUrl && isImage && (
            <MessageImage msg={item} onPress={openLightbox} />
          )}

          {item.fileUrl && isAudio && (
            <View style={localStyles.audioAttachment}>
              <Ionicons name="musical-note" size={20} color={colors.accent} />
              <Text style={localStyles.audioText}>Voice message</Text>
            </View>
          )}

          {item.fileUrl && !isImage && !isAudio && (
            <TouchableOpacity
              style={localStyles.fileAttachment}
              onPress={() => Alert.alert('File', item.fileUrl.split('/').pop())}
            >
              <Ionicons name="document-outline" size={20} color="#aaa" />
              <Text style={localStyles.fileName} numberOfLines={1}>
                {item.fileUrl.split('/').pop() || 'File'}
              </Text>
              <Ionicons name="download-outline" size={16} color={colors.accent} />
            </TouchableOpacity>
          )}

          {!!item.content && (
            <Text style={[
              localStyles.messageText,
              item.content.startsWith('🔒') && localStyles.errorText,
            ]}>
              {item.content}
            </Text>
          )}

          <View style={localStyles.metaRow}>
            <Text style={localStyles.time}>{timeStr}</Text>
            {statusIcon}
          </View>
        </TouchableOpacity>
      </>
    );
  };

  const bottomOffset = keyboardHeight > 0
    ? (Platform.OS === 'ios' ? keyboardHeight : 0)
    : 0;

  return (
    <SafeAreaView style={[commonStyles.container, { padding: 0 }]}>
      {loading && messages.length === 0 ? (
        <View style={commonStyles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[commonStyles.text, { marginTop: spacing.md }]}>Loading messages...</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          contentContainerStyle={{
            paddingVertical: spacing.lg,
            paddingHorizontal: spacing.md,
            paddingBottom: bottomOffset + 80,
          }}
          onEndReached={() => { if (!loading && hasMore && messages.length) loadMessages(true); }}
          onEndReachedThreshold={0.3}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <View style={commonStyles.emptyContainer}>
              <Ionicons name="chatbubble-ellipses-outline" size={64} color="#444" />
              <Text style={commonStyles.empty}>No messages yet</Text>
              <Text style={commonStyles.emptySub}>Say hello!</Text>
            </View>
          }
        />
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        style={[localStyles.inputWrapper, { bottom: bottomOffset }]}
      >
        <BlurView intensity={20} tint="dark" style={localStyles.inputContainer}>
          <TouchableOpacity onPress={pickImage} style={localStyles.attachButton}>
            <Ionicons name="image-outline" size={24} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={pickFile} style={localStyles.attachButton}>
            <Ionicons name="attach-outline" size={24} color={colors.textMuted} />
          </TouchableOpacity>

          {attachment && (
            <View style={localStyles.attachmentPreview}>
              <Text style={localStyles.attachmentName} numberOfLines={1}>{attachment.name}</Text>
              <TouchableOpacity onPress={() => setAttachment(null)}>
                <Ionicons name="close-circle" size={18} color={colors.danger} />
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity onPress={handleRecordPress} style={localStyles.attachButton}>
            <Ionicons
              name={isRecording ? 'stop-circle' : 'mic'}
              size={24}
              color={isRecording ? colors.danger : colors.textMuted}
            />
          </TouchableOpacity>

          <TextInput
            style={localStyles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Type a message..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxHeight={100}
            onFocus={() => {
              setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 300);
            }}
          />

          <TouchableOpacity
            style={[
              localStyles.sendButton,
              (sending || (!input.trim() && !attachment)) && localStyles.sendDisabled
            ]}
            onPress={handleSend}
            disabled={sending || (!input.trim() && !attachment)}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="send" size={20} color="#fff" />
            )}
          </TouchableOpacity>
        </BlurView>
      </KeyboardAvoidingView>

      <Modal
        visible={lightboxVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxVisible(false)}
      >
        <View style={localStyles.lightboxOverlay}>
          <TouchableOpacity
            style={localStyles.lightboxClose}
            onPress={() => setLightboxVisible(false)}
          >
            <Ionicons name="close" size={30} color="#fff" />
          </TouchableOpacity>
          {lightboxUri && (
            <Image
              source={{ uri: lightboxUri }}
              style={localStyles.lightboxImage}
              resizeMode="contain"
            />
          )}
          <TouchableOpacity style={localStyles.lightboxShareBtn} onPress={shareLightboxImage}>
            <Ionicons name="share-outline" size={18} color="#fff" />
            <Text style={localStyles.lightboxShareText}>Share</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ===================== ЛОКАЛЬНЫЕ СТИЛИ (только уникальные) =====================
const localStyles = StyleSheet.create({
  // Хедер
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: spacing.sm,
  },
  headerBtn: {
    padding: 6,
    marginLeft: spacing.xs,
  },

  // Дата-разделитель
  dateDivider: {
    alignItems: 'center',
    marginVertical: spacing.md,
  },
  dateText: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: spacing.borderRadiusSmall,
    fontWeight: typography.fontWeight.medium,
    letterSpacing: typography.letterSpacing.wide,
    overflow: 'hidden',
  },

  // Сообщения
  messageRow: {
    marginVertical: spacing.xs,
    maxWidth: '78%',
    padding: spacing.md,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  myMessage: {
    alignSelf: 'flex-end',
    backgroundColor: colors.accent,
    borderBottomRightRadius: 4,
    marginLeft: '22%',
  },
  otherMessage: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderBottomLeftRadius: 4,
    marginRight: '22%',
  },
  sendingMessage: {
    opacity: 0.7,
  },
  senderName: {
    color: colors.accent,
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.xs,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.wide,
  },
  messageText: {
    color: colors.textMain,
    fontSize: typography.fontSize.base,
    lineHeight: 21,
    letterSpacing: typography.letterSpacing.normal,
  },
  errorText: {
    color: '#ff6b6b',
    fontStyle: 'italic',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  time: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.normal,
  },
  statusIcon: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: -1,
    marginLeft: spacing.xs,
  },
  statusRead: {
    color: '#74b9ff',
  },

  // Файлы и вложения
  fileAttachment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: spacing.md,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  fileName: {
    color: colors.textMain,
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
  audioAttachment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: spacing.md,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  audioText: {
    color: colors.textMain,
    fontSize: typography.fontSize.sm,
  },
  messageImage: {
    width: 220,
    height: 220,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.xs,
  },
  imagePlaceholder: {
    width: 220,
    height: 140,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.xs,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Input область
  inputWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  inputContainer: {
    flexDirection: 'row',
    padding: spacing.sm,
    alignItems: 'center',
    backgroundColor: 'rgba(30,30,45,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  attachButton: {
    padding: spacing.sm,
  },
  attachmentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: spacing.borderRadiusSmall,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginRight: spacing.xs,
    maxWidth: 120,
  },
  attachmentName: {
    color: colors.textMain,
    fontSize: typography.fontSize.sm,
    flexShrink: 1,
    marginRight: spacing.xs,
  },
  input: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textMain,
    maxHeight: 100,
    minHeight: 40,
    fontSize: typography.fontSize.base,
  },
  sendButton: {
    marginLeft: spacing.xs,
    backgroundColor: colors.accent,
    borderRadius: 22,
    padding: spacing.md,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.4,
  },

  // Лайтбокс
  lightboxOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.94)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxClose: {
    position: 'absolute',
    top: 50,
    right: spacing.xl,
    zIndex: 1,
    padding: spacing.md,
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
  lightboxShareBtn: {
    position: 'absolute',
    bottom: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg,
    borderRadius: spacing.borderRadiusFull,
  },
  lightboxShareText: {
    color: '#fff',
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.base,
  },
});