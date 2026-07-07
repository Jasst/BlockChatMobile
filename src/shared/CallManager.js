// shared/CallManager.js
import * as WebRTC from 'expo-webrtc';
import * as Audio from 'expo-av';
import { getWsClient } from './rn_core';
import { API_BASE_URL } from '../config/constants';

class CallManager {
  constructor() {
    this.pc = null;
    this.localStream = null;
    this.remoteStream = null;
    this.currentCallId = null;
    this.currentPartner = null;
    this.isInitiator = false;
    this.isAudioOnly = true;          // true = только аудио, false = видео
    this.isMuted = false;
    this.isSpeakerEnabled = false;
    this.isVideoEnabled = false;
    this.callStartTime = null;
    this.durationInterval = null;
    this.iceServers = [];
    this._incomingModal = null;       // для хранения ссылки на модалку входящего вызова
    this._connectTimeout = null;
    this._disconnectTimer = null;
    this.pendingCandidates = [];
    this.pendingAnswer = null;
    this.isEstablishing = false;

    // Ссылка на экран звонка (будет устанавливаться при монтировании)
    this.callScreenRef = null;
  }

  // ===== 1. Получение ICE-серверов с сервера =====
  async getIceServers() {
    try {
      const res = await fetch(`${API_BASE_URL}/calls/turn-credentials`);
      const data = await res.json();
      this.iceServers = data.iceServers || [];
      return this.iceServers;
    } catch (e) {
      console.warn('Failed to load TURN config, fallback to STUN only', e);
      return [{ urls: 'stun:stun.l.google.com:19302' }];
    }
  }

  // ===== 2. Инициализация (вызывать при старте приложения) =====
  async init() {
    await this.getIceServers();
    // Запрос разрешений на камеру и микрофон заранее (по желанию)
    // await this.requestPermissions();
  }

  // ===== 3. Запрос разрешений =====
  async requestPermissions() {
    const { status: camera } = await WebRTC.mediaDevices.getUserMedia({ video: true })
      .then(() => ({ status: 'granted' }))
      .catch(() => ({ status: 'denied' }));
    const { status: audio } = await WebRTC.mediaDevices.getUserMedia({ audio: true })
      .then(() => ({ status: 'granted' }))
      .catch(() => ({ status: 'denied' }));
    return { camera: camera === 'granted', audio: audio === 'granted' };
  }

  // ===== 4. Создание исходящего звонка =====
  async makeCall(partnerAddress, isVideo = false, partnerName = '') {
    if (this.currentCallId) {
      // Если звонок уже активен, завершаем его
      this.endCall();
      await new Promise(r => setTimeout(r, 500));
    }

    this.isEstablishing = true;
    try {
      this.isAudioOnly = !isVideo;
      this.currentPartner = partnerAddress;
      this.isInitiator = true;
      this.currentCallId = `call_${Date.now()}_${Math.random().toString(36)}`;

      // Получаем медиапоток
      const constraints = { audio: true, video: isVideo };
      this.localStream = await WebRTC.mediaDevices.getUserMedia(constraints);

      // Создаём PeerConnection
      await this.createPeerConnection();

      // Добавляем треки
      this.localStream.getTracks().forEach(track => {
        this.pc.addTrack(track, this.localStream);
      });

      // Создаём offer
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);

      // Отправляем сигнал
      const ws = getWsClient();
      ws.send({
        type: 'call_offer',
        target: partnerAddress,
        call_id: this.currentCallId,
        sdp: offer,
        video: isVideo,
      });

      // Показываем экран звонка (через навигацию)
      this.navigateToCallScreen('outgoing', partnerName || partnerAddress.slice(0, 10));

      // Запускаем таймер ожидания подключения
      this._connectTimeout = setTimeout(() => {
        if (this.pc && this.pc.connectionState !== 'connected') {
          this.endCall();
          this.showToast('Call failed: connection timeout');
        }
      }, 30000);

    } catch (err) {
      console.error('makeCall error:', err);
      this.endCall();
      this.showToast('Cannot start call: ' + err.message);
    } finally {
      setTimeout(() => { this.isEstablishing = false; }, 5000);
    }
  }

  // ===== 5. Ответ на входящий звонок =====
  async answerCall(callId, fromAddress, offerSdp, partnerName = '', isVideo = false) {
    this.stopIncomingSound();
    this.isEstablishing = true;
    try {
      this.currentCallId = callId;
      this.currentPartner = fromAddress;
      this.isInitiator = false;
      this.isAudioOnly = !isVideo;

      const constraints = { audio: true, video: isVideo };
      this.localStream = await WebRTC.mediaDevices.getUserMedia(constraints);

      await this.createPeerConnection();
      this.localStream.getTracks().forEach(track => {
        this.pc.addTrack(track, this.localStream);
      });

      // Устанавливаем удалённое описание
      await this.pc.setRemoteDescription(new WebRTC.RTCSessionDescription(offerSdp));
      this.flushPendingCandidates();

      // Создаём ответ
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);

      const ws = getWsClient();
      ws.send({
        type: 'call_answer',
        target: fromAddress,
        call_id: callId,
        sdp: answer,
      });

      this.navigateToCallScreen('active', partnerName || fromAddress.slice(0, 10));

    } catch (err) {
      console.error('answerCall error:', err);
      this.endCall();
      this.showToast('Cannot answer call: ' + err.message);
    } finally {
      setTimeout(() => { this.isEstablishing = false; }, 5000);
    }
  }

  // ===== 6. Создание PeerConnection =====
  async createPeerConnection() {
    if (this.pc) {
      this.pc.close();
    }
    this.pendingCandidates = [];
    this.pendingAnswer = null;

    const config = { iceServers: this.iceServers };
    this.pc = new WebRTC.RTCPeerConnection(config);

    // Обработка ICE-кандидатов
    this.pc.onicecandidate = (event) => {
      if (event.candidate && this.currentPartner) {
        const ws = getWsClient();
        ws.send({
          type: 'call_ice',
          target: this.currentPartner,
          call_id: this.currentCallId,
          candidate: event.candidate,
        });
      }
    };

    // Обработка удалённого потока
    this.pc.ontrack = (event) => {
      this.remoteStream = event.streams[0];
      // Передаём поток в UI
      if (this.callScreenRef) {
        this.callScreenRef.setRemoteStream(this.remoteStream);
      }
      // Если звонок был аудио, но пришло видео – обновляем UI
      if (this.remoteStream && this.remoteStream.getVideoTracks().length > 0) {
        this.isAudioOnly = false;
        if (this.callScreenRef) {
          this.callScreenRef.setVideoMode(true);
        }
      }
    };

    // Статус соединения
    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState;
      console.log('[CallManager] connection state:', state);
      if (state === 'failed' || state === 'closed') {
        this.endCall();
      } else if (state === 'connected') {
        if (this._connectTimeout) clearTimeout(this._connectTimeout);
        this.isEstablishing = false;
        if (this.callScreenRef) {
          this.callScreenRef.setStatus('connected');
        }
        if (!this.callStartTime) this.startCallTimer();
      }
    };

    // ICE-состояние (для перезапуска при проблемах)
    this.pc.oniceconnectionstatechange = () => {
      const state = this.pc.iceConnectionState;
      if (state === 'failed' && this.currentPartner) {
        this.restartIce();
      } else if (state === 'disconnected') {
        if (this._disconnectTimer) clearTimeout(this._disconnectTimer);
        this._disconnectTimer = setTimeout(() => {
          if (this.pc && this.pc.iceConnectionState === 'disconnected') {
            this.restartCallFull();
          }
        }, 20000);
      } else if (state === 'connected' || state === 'completed') {
        if (this._disconnectTimer) clearTimeout(this._disconnectTimer);
      }
    };
  }

  // ===== 7. Обработка удалённого SDP ответа =====
  handleRemoteAnswer(answerSdp) {
    if (!this.pc || !this.pc.localDescription) {
      this.pendingAnswer = answerSdp;
      return;
    }
    this.pc.setRemoteDescription(new WebRTC.RTCSessionDescription(answerSdp))
      .then(() => this.flushPendingCandidates())
      .catch(err => console.error('setRemoteDescription answer error:', err));
  }

  // ===== 8. Обработка удалённого ICE-кандидата =====
  handleRemoteIce(candidate) {
    if (!candidate) return;
    if (!this.pc || !this.pc.remoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    this.pc.addIceCandidate(new WebRTC.RTCIceCandidate(candidate))
      .catch(err => console.warn('addIceCandidate error:', err));
  }

  // ===== 9. Flush буферизованных кандидатов =====
  flushPendingCandidates() {
    if (!this.pc) return;
    for (const cand of this.pendingCandidates) {
      this.pc.addIceCandidate(new WebRTC.RTCIceCandidate(cand))
        .catch(err => console.warn('add buffered candidate error:', err));
    }
    this.pendingCandidates = [];
    if (this.pendingAnswer) {
      const ans = this.pendingAnswer;
      this.pendingAnswer = null;
      this.handleRemoteAnswer(ans);
    }
  }

  // ===== 10. ICE-рестарт =====
  async restartIce() {
    if (!this.pc || !this.currentPartner) return;
    try {
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      const ws = getWsClient();
      ws.send({
        type: 'call_offer',
        target: this.currentPartner,
        call_id: this.currentCallId,
        sdp: offer,
        is_restart: true,
      });
      console.log('[CallManager] ICE restart sent');
    } catch (e) {
      console.error('ICE restart failed:', e);
      this.restartCallFull();
    }
  }

  // ===== 11. Полный перезапуск звонка (для инициатора) =====
  async restartCallFull() {
    if (!this.isInitiator) {
      this.endCall();
      this.showToast('Call lost');
      return;
    }
    const partner = this.currentPartner;
    const isVideo = !this.isAudioOnly;
    const name = this.callScreenRef?.getPartnerName?.() || '';
    this.endCall();
    await new Promise(r => setTimeout(r, 500));
    await this.makeCall(partner, isVideo, name);
  }

  // ===== 12. Завершение звонка =====
  endCall() {
    this.stopIncomingSound();
    this.stopCallTimer();
    if (this._connectTimeout) clearTimeout(this._connectTimeout);
    if (this._disconnectTimer) clearTimeout(this._disconnectTimer);

    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    if (this.remoteStream) {
      this.remoteStream.getTracks().forEach(t => t.stop());
      this.remoteStream = null;
    }
    this.pendingCandidates = [];
    this.pendingAnswer = null;

    if (this.currentPartner && this.currentCallId) {
      const ws = getWsClient();
      ws.send({ type: 'call_hangup', target: this.currentPartner, call_id: this.currentCallId });
    }

    this.currentPartner = null;
    this.currentCallId = null;
    this.isEstablishing = false;
    this.isVideoEnabled = false;

    // Закрыть экран звонка
    if (this.callScreenRef) {
      this.callScreenRef.closeScreen();
    }
    this.showToast('Call ended');
  }

  // ===== 13. Отклонение входящего звонка =====
  rejectCall(callId, from) {
    const ws = getWsClient();
    ws.send({ type: 'call_reject', target: from, call_id: callId });
    this.hideIncomingModal();
    this.showToast('Call rejected');
  }

  // ===== 14. Управление микрофоном =====
  toggleMute() {
    if (!this.localStream) return;
    this.isMuted = !this.isMuted;
    this.localStream.getAudioTracks().forEach(track => track.enabled = !this.isMuted);
    if (this.callScreenRef) {
      this.callScreenRef.setMuted(this.isMuted);
    }
  }

  // ===== 15. Управление камерой =====
  toggleVideo() {
    if (!this.localStream) return;
    const videoTracks = this.localStream.getVideoTracks();
    if (videoTracks.length === 0) return;
    this.isVideoEnabled = !this.isVideoEnabled;
    videoTracks.forEach(t => t.enabled = this.isVideoEnabled);
    if (this.callScreenRef) {
      this.callScreenRef.setVideoEnabled(this.isVideoEnabled);
    }
  }

  // ===== 16. Переключение динамика (громкая связь) =====
  async toggleSpeaker() {
    // Используем expo-av для переключения аудио-маршрута
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: !this.isSpeakerEnabled,
      });
      this.isSpeakerEnabled = !this.isSpeakerEnabled;
      if (this.callScreenRef) {
        this.callScreenRef.setSpeakerEnabled(this.isSpeakerEnabled);
      }
    } catch (e) {
      console.warn('Speaker toggle error:', e);
    }
  }

  // ===== 17. Таймер разговора =====
  startCallTimer() {
    if (this.durationInterval) clearInterval(this.durationInterval);
    this.callStartTime = Date.now();
    this.durationInterval = setInterval(() => {
      if (this.callScreenRef) {
        const elapsed = Date.now() - this.callStartTime;
        this.callScreenRef.setDuration(this.formatDuration(elapsed));
      }
    }, 1000);
  }

  stopCallTimer() {
    if (this.durationInterval) {
      clearInterval(this.durationInterval);
      this.durationInterval = null;
    }
    this.callStartTime = null;
  }

  formatDuration(ms) {
    const totalSec = Math.floor(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  // ===== 18. Навигация на экран звонка =====
  navigateToCallScreen(mode, partnerName) {
    // Получаем навигатор из глобального контекста (должен быть установлен в App)
    const navigator = global.navigationRef;
    if (navigator) {
      navigator.navigate('Call', {
        mode,          // 'outgoing' | 'active' | 'incoming'
        partnerName,
        callManager: this,
      });
    } else {
      console.warn('Navigation ref not set, cannot open CallScreen');
    }
  }

  // ===== 19. Уведомления / тосты =====
  showToast(msg) {
    // Если у вас есть система уведомлений, используйте её
    console.log('[CallManager] Toast:', msg);
    // Например, можно через Alert.alert (но для простоты используем console)
    // В реальном приложении используйте NotificationManager или Alert
  }

  // ===== 20. Звук входящего вызова (заглушка) =====
  playIncomingSound() {
    // Можно реализовать через expo-av воспроизведение короткого звука
    console.log('🔔 Incoming call sound');
  }

  stopIncomingSound() {
    // Остановка звука
  }

  hideIncomingModal() {
    // Закрыть модалку входящего вызова (если используете модалку, а не экран)
    // В нашем случае мы используем экран Call, поэтому этот метод можно не использовать
  }

  // ===== 21. Обработка сигналов WebSocket =====
  handleCallSignal(data) {
    const { type, call_id, from, sdp, candidate, from_name, video } = data;

    // Игнорируем устаревшие сигналы
    if (call_id && this.currentCallId && call_id !== this.currentCallId) {
      console.warn('Stale signal ignored', call_id);
      return;
    }

    switch (type) {
      case 'incoming_call':
        if (this.currentCallId) {
          // Занято – отклоняем
          const ws = getWsClient();
          ws.send({ type: 'call_reject', target: from, call_id });
          return;
        }
        // Показываем входящий вызов – открываем CallScreen в режиме incoming
        this.currentCallId = call_id;
        this.currentPartner = from;
        this.isInitiator = false;
        this.isAudioOnly = !video;
        this.playIncomingSound();
        // Навигация на экран звонка в режиме incoming
        this.navigateToCallScreen('incoming', from_name || from.slice(0, 10));
        // Сохраняем offer для ответа
        this._pendingOffer = sdp;
        break;

      case 'call_answer':
        this.handleRemoteAnswer(sdp);
        break;

      case 'call_ice':
        this.handleRemoteIce(candidate);
        break;

      case 'call_hangup':
        this.endCall();
        break;

      case 'call_reject':
        this.endCall();
        this.showToast('Call rejected');
        break;

      default:
        break;
    }
  }
}

// Создаём и экспортируем синглтон
const callManager = new CallManager();
export default callManager;