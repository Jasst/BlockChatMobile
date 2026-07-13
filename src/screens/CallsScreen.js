// src/screens/CallsScreen.js
import React from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCallStore } from '../store/callStore';
import callManager from '../shared/CallManager';
import { colors, spacing, typography, commonStyles } from '../styles';

export default function CallsScreen() {
  const { calls, clearCalls } = useCallStore();

  const formatDuration = (seconds) => {
    if (seconds === undefined || seconds === null) return '—';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatTime = (ts) => {
    if (!ts) return '';
    const date = new Date(ts);
    return date.toLocaleString(undefined, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleCallBack = (item) => {
    callManager.makeCall(item.partnerAddress, item.video || false, item.partnerName);
  };

  const handleClearHistory = () => {
    Alert.alert(
      'Clear History',
      'Delete all call records?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: clearCalls },
      ]
    );
  };

  const renderItem = ({ item }) => {
    const isIncoming = item.direction === 'incoming';
    const isAnswered = item.answered;
    const iconName = isIncoming ? 'call-outline' : 'call-outline';
    const iconColor = isIncoming
      ? isAnswered
        ? colors.success
        : colors.danger
      : colors.accent;

    const videoIcon = item.video ? <Ionicons name="videocam" size={14} color={colors.textMuted} /> : null;

    return (
      <TouchableOpacity
        style={styles.item}
        onPress={() => handleCallBack(item)}
        activeOpacity={0.7}
      >
        <View style={[styles.iconContainer, { backgroundColor: iconColor + '20' }]}>
          <Ionicons name={iconName} size={24} color={iconColor} />
        </View>
        <View style={styles.info}>
          <Text style={styles.name}>
            {item.partnerName} {videoIcon}
          </Text>
          <Text style={styles.meta}>
            {isIncoming ? (isAnswered ? 'Входящий' : 'Пропущенный') : 'Исходящий'} • {formatTime(item.startTime)}
          </Text>
        </View>
        <Text style={styles.duration}>{formatDuration(item.duration)}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={commonStyles.container}>
      <View style={commonStyles.header}>
        <Text style={commonStyles.headerTitle}>Calls</Text>
        {calls.length > 0 && (
          <TouchableOpacity onPress={handleClearHistory} style={{ padding: 8 }}>
            <Ionicons name="trash-outline" size={22} color={colors.danger} />
          </TouchableOpacity>
        )}
      </View>
      <FlatList
        data={calls}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={commonStyles.emptyContainer}>
            <Ionicons name="call-outline" size={64} color="#444" />
            <Text style={commonStyles.empty}>No calls yet</Text>
            <Text style={commonStyles.emptySub}>Your call history will appear here</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  info: {
    flex: 1,
  },
  name: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.medium,
  },
  meta: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  duration: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    fontVariant: ['tabular-nums'],
  },
});