// src/screens/CallScreen.js
import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { RTCView } from 'expo-webrtc';
import { Ionicons } from '@expo/vector-icons';

export default function CallScreen({ route, navigation }) {
  const { mode, partnerName, callManager } = route.params;
  const [remoteStream, setRemoteStream] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [duration, setDuration] = useState('00:00');
  const [muted, setMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(false);

  // Связываем CallManager с этим экраном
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

    // Передаём локальный поток в экран
    setLocalStream(callManager.localStream);

    // Если режим incoming – нужно ответить на звонок по нажатию кнопки "Принять"
    // Если outgoing – звонок уже начат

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

  const renderControls = () => {
    if (mode === 'incoming') {
      return (
        <View style={styles.controls}>
          <TouchableOpacity style={[styles.button, styles.rejectBtn]} onPress={() => callManager.rejectCall(callManager.currentCallId, callManager.currentPartner)}>
            <Ionicons name="call" size={32} color="red" />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, styles.acceptBtn]} onPress={handleAccept}>
            <Ionicons name="call" size={32} color="green" />
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.controls}>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleMute()}>
          <Ionicons name={muted ? 'mic-off' : 'mic'} size={32} color="white" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleVideo()}>
          <Ionicons name={videoEnabled ? 'videocam' : 'videocam-off'} size={32} color="white" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => callManager.toggleSpeaker()}>
          <Ionicons name={speakerEnabled ? 'volume-high' : 'volume-low'} size={32} color="white" />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, styles.endBtn]} onPress={() => callManager.endCall()}>
          <Ionicons name="call" size={32} color="red" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Видео удалённого участника */}
      <RTCView streamURL={remoteStream?.toURL()} style={styles.remoteVideo} objectFit="cover" />
      {/* Локальное видео (маленькое) */}
      <RTCView streamURL={localStream?.toURL()} style={styles.localVideo} mirror={true} objectFit="cover" />

      <View style={styles.info}>
        <Text style={styles.name}>{partnerName}</Text>
        <Text style={styles.status}>{status === 'connected' ? `Connected ${duration}` : 'Connecting...'}</Text>
      </View>

      {renderControls()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  remoteVideo: { flex: 1 },
  localVideo: {
    position: 'absolute',
    top: 40,
    right: 20,
    width: 120,
    height: 160,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#fff',
  },
  info: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  name: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  status: { color: '#ddd', fontSize: 16, marginTop: 4 },
  controls: {
    position: 'absolute',
    bottom: 40,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 30,
  },
  button: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtn: { backgroundColor: '#4CAF50' },
  rejectBtn: { backgroundColor: '#F44336' },
  endBtn: { backgroundColor: '#F44336' },
});