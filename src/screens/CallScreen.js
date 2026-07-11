// src/screens/CallScreen.js
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { RTCView } from 'expo-webrtc';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, typography, commonStyles } from '../styles';
import { GlassCard } from '../components/GlassCard';

export default function CallScreen({ route, navigation }) {
  const { mode, partnerName, callManager } = route.params;
  const [remoteStream, setRemoteStream] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [duration, setDuration] = useState('00:00');
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(false);

  // Регистрируем колбэки для CallManager
  useEffect(() => {
    callManager.callScreenRef = {
      setRemoteStream: (stream) => setRemoteStream(stream),
      setLocalStream: (stream) => setLocalStream(stream),
      setStatus: (s) => setStatus(s),
      setDuration: (d) => setDuration(d),
      setMuted: (m) => setMuted(m),
      setVideoEnabled: (v) => setVideoEnabled(v),
      setSpeakerEnabled: (s) => setSpeakerEnabled(s),
      closeScreen: () => navigation.goBack(),
      getPartnerName: () => partnerName,
    };

    setLocalStream(callManager.localStream);

    return () => {
      callManager.callScreenRef = null;
    };
  }, []);

  const handleAccept = () => {
    const offer = callManager._pendingOffer;
    if (offer) {
      callManager.answerCall(
        callManager.currentCallId,
        callManager.currentPartner,
        offer,
        partnerName,
        !callManager.isAudioOnly
      );
    }
  };

  // Рендер кнопок в зависимости от режима
  const renderControls = () => {
    if (mode === 'incoming') {
      return (
        <View style={styles.controls}>
          <TouchableOpacity
            style={[styles.button, styles.rejectBtn]}
            onPress={() =>
              callManager.rejectCall(callManager.currentCallId, callManager.currentPartner)
            }
          >
            <Ionicons name="call" size={32} color={colors.danger} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.acceptBtn]}
            onPress={handleAccept}
          >
            <Ionicons name="call" size={32} color={colors.success} />
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.controls}>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleMute()}>
          <Ionicons name={muted ? 'mic-off' : 'mic'} size={32} color={colors.white} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleVideo()}>
          <Ionicons
            name={videoEnabled ? 'videocam' : 'videocam-off'}
            size={32}
            color={colors.white}
          />
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleSpeaker()}>
          <Ionicons
            name={speakerEnabled ? 'volume-high' : 'volume-low'}
            size={32}
            color={colors.white}
          />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.endBtn]} onPress={() => callManager.endCall()}>
          <Ionicons name="call" size={32} color={colors.white} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Видео удалённого участника */}
      <RTCView
        streamURL={remoteStream?.toURL()}
        style={styles.remoteVideo}
        objectFit="cover"
      />

      {/* Видео себя (маленькое окно) */}
      <RTCView
        streamURL={localStream?.toURL()}
        style={styles.localVideo}
        mirror
        objectFit="cover"
      />

      {/* Информационная панель (стеклянная карточка) */}
      <GlassCard style={styles.infoCard}>
        <Text style={styles.name}>{partnerName}</Text>
        <Text style={styles.statusText}>
          {status === 'connected' ? `Connected ${duration}` : 'Connecting...'}
        </Text>
      </GlassCard>

      {/* Кнопки управления */}
      {renderControls()}
    </SafeAreaView>
  );
}

// ===== ЛОКАЛЬНЫЕ СТИЛИ (только уникальные для этого экрана) =====
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
  },
  remoteVideo: {
    flex: 1,
  },
  localVideo: {
    position: 'absolute',
    top: spacing.xxxl,
    right: spacing.xl,
    width: 120,
    height: 160,
    borderRadius: spacing.borderRadiusSmall,
    borderWidth: 2,
    borderColor: colors.white,
  },
  infoCard: {
    position: 'absolute',
    top: spacing.huge,
    left: spacing.xl,
    right: spacing.xl,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    backgroundColor: 'rgba(0,0,0,0.6)', // поверх стекла, чтобы текст был читаем
    borderColor: 'rgba(255,255,255,0.15)',
  },
  name: {
    color: colors.white,
    fontSize: typography.fontSize.xxxl,
    fontWeight: typography.fontWeight.bold,
  },
  statusText: {
    color: '#ddd',
    fontSize: typography.fontSize.lg,
    marginTop: spacing.xs,
  },
  controls: {
    position: 'absolute',
    bottom: spacing.xxxl,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.xxxl,
  },
  button: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtn: {
    backgroundColor: colors.success,
  },
  rejectBtn: {
    backgroundColor: colors.danger,
  },
  endBtn: {
    backgroundColor: colors.danger,
  },
});