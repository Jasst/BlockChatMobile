// shared/CallManager.js
import * as WebRTC from 'expo-webrtc';
import * as Audio from 'expo-av';
import { getWsClient } from './rn_core';
import { API_BASE_URL } from '../config/constants';
import { useCallStore } from '../store/callStore';
import { navigationRef } from '../navigation/RootNavigation'; // ✅ импортируем навигацию

class CallManager {
  constructor() {
    this.pc = null;
    this.localStream = null;
    this.remoteStream = null;
    this.currentCallId = null;
    this.currentPartner = null;
    this.isInitiator = false;
    this.isAudioOnly = true;
    this.isMuted = false;
    this.isSpeakerEnabled = false;
    this.isVideoEnabled = false;
    this.callStartTime = null;
    this.durationInterval = null;
    this.iceServers = [];
    this._incomingModal = null;
    this._connectTimeout = null;
    this._disconnectTimer = null;
    this.pendingCandidates = [];
    this.pendingAnswer = null;
    this.isEstablishing = false;
    this.callScreenRef = null;
    this._pendingOffer = null;
    this._callRecordId = null;
  }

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

  async init() {
    await this.getIceServers();
  }

  async requestPermissions() {
    const { status: camera } = await WebRTC.mediaDevices.getUserMedia({ video: true })
      .then(() => ({ status: 'granted' }))
      .catch(() => ({ status: 'denied' }));
    const { status: audio } = await WebRTC.mediaDevices.getUserMedia({ audio: true })
      .then(() => ({ status: 'granted' }))
      .catch(() => ({ status: 'denied' }));
    return { camera: camera === 'granted', audio: audio === 'granted' };
  }

  async makeCall(partnerAddress, isVideo = false, partnerName = '') {
    if (this.currentCallId) {
      this.endCall();
      await new Promise(r => setTimeout(r, 500));
    }

    this.isEstablishing = true;
    try {
      this.isAudioOnly = !isVideo;
      this.currentPartner = partnerAddress;
      this.isInitiator = true;
      this.currentCallId = `call_${Date.now()}_${Math.random().toString(36)}`;
      this.callStartTime = Date.now();

      const record = {
        id: this.currentCallId,
        partnerAddress,
        partnerName: partnerName || partnerAddress.slice(0, 10),
        direction: 'outgoing',
        startTime: this.callStartTime,
        endTime: null,
        duration: 0,
        answered: false,
        video: isVideo,
      };
      useCallStore.getState().addCall(record);
      this._callRecordId = this.currentCallId;

      const constraints = { audio: true, video: isVideo };
      this.localStream = await WebRTC.mediaDevices.getUserMedia(constraints);

      await this.createPeerConnection();

      this.localStream.getTracks().forEach(track => {
        this.pc.addTrack(track, this.localStream);
      });

      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);

      const ws = getWsClient();
      ws.send({
        type: 'call_offer',
        target: partnerAddress,
        call_id: this.currentCallId,
        sdp: offer,
        video: isVideo,
      });

      this.navigateToCallScreen('outgoing', partnerName || partnerAddress.slice(0, 10));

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

  async answerCall(callId, fromAddress, offerSdp, partnerName = '', isVideo = false) {
    this.stopIncomingSound();
    this.isEstablishing = true;
    try {
      this.currentCallId = callId;
      this.currentPartner = fromAddress;
      this.isInitiator = false;
      this.isAudioOnly = !isVideo;
      this.callStartTime = Date.now();

      const store = useCallStore.getState();
      const existing = store.calls.find(c => c.id === callId);
      if (existing) {
        store.updateCall(callId, { answered: true, startTime: this.callStartTime });
      } else {
        const record = {
          id: callId,
          partnerAddress: fromAddress,
          partnerName: partnerName || fromAddress.slice(0, 10),
          direction: 'incoming',
          startTime: this.callStartTime,
          endTime: null,
          duration: 0,
          answered: true,
          video: isVideo,
        };
        store.addCall(record);
        this._callRecordId = callId;
      }

      const constraints = { audio: true, video: isVideo };
      this.localStream = await WebRTC.mediaDevices.getUserMedia(constraints);

      await this.createPeerConnection();
      this.localStream.getTracks().forEach(track => {
        this.pc.addTrack(track, this.localStream);
      });

      await this.pc.setRemoteDescription(new WebRTC.RTCSessionDescription(offerSdp));
      this.flushPendingCandidates();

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

  async createPeerConnection() {
    if (this.pc) {
      this.pc.close();
    }
    this.pendingCandidates = [];
    this.pendingAnswer = null;

    const config = { iceServers: this.iceServers };
    this.pc = new WebRTC.RTCPeerConnection(config);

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

    this.pc.ontrack = (event) => {
      this.remoteStream = event.streams[0];
      if (this.callScreenRef) {
        this.callScreenRef.setRemoteStream(this.remoteStream);
      }
      if (this.remoteStream && this.remoteStream.getVideoTracks().length > 0) {
        this.isAudioOnly = false;
        if (this.callScreenRef) {
          this.callScreenRef.setVideoMode(true);
        }
      }
    };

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
        if (this._callRecordId) {
          useCallStore.getState().updateCall(this._callRecordId, { answered: true });
        }
      }
    };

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

  handleRemoteAnswer(answerSdp) {
    if (!this.pc || !this.pc.localDescription) {
      this.pendingAnswer = answerSdp;
      return;
    }
    this.pc.setRemoteDescription(new WebRTC.RTCSessionDescription(answerSdp))
      .then(() => this.flushPendingCandidates())
      .catch(err => console.error('setRemoteDescription answer error:', err));
  }

  handleRemoteIce(candidate) {
    if (!candidate) return;
    if (!this.pc || !this.pc.remoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    this.pc.addIceCandidate(new WebRTC.RTCIceCandidate(candidate))
      .catch(err => console.warn('addIceCandidate error:', err));
  }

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

  endCall() {
    this.stopIncomingSound();
    this.stopCallTimer();
    if (this._connectTimeout) clearTimeout(this._connectTimeout);
    if (this._disconnectTimer) clearTimeout(this._disconnectTimer);

    if (this.currentCallId && this.currentPartner) {
      const endTime = Date.now();
      const duration = this.callStartTime ? Math.floor((endTime - this.callStartTime) / 1000) : 0;
      const store = useCallStore.getState();
      const existing = store.calls.find(c => c.id === this.currentCallId);
      if (existing) {
        store.updateCall(this.currentCallId, {
          endTime,
          duration,
          answered: existing.answered || (this.pc?.connectionState === 'connected'),
        });
      } else {
        const record = {
          id: this.currentCallId,
          partnerAddress: this.currentPartner,
          partnerName: this.callScreenRef?.getPartnerName?.() || this.currentPartner.slice(0, 10),
          direction: this.isInitiator ? 'outgoing' : 'incoming',
          startTime: this.callStartTime || endTime,
          endTime,
          duration,
          answered: this.pc?.connectionState === 'connected',
          video: !this.isAudioOnly,
        };
        store.addCall(record);
      }
    }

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

    if (this.callScreenRef) {
      this.callScreenRef.closeScreen();
    }
    this.showToast('Call ended');
  }

  rejectCall(callId, from) {
    const ws = getWsClient();
    ws.send({ type: 'call_reject', target: from, call_id: callId });
    this.hideIncomingModal();
    const record = {
      id: callId,
      partnerAddress: from,
      partnerName: this.callScreenRef?.getPartnerName?.() || from.slice(0, 10),
      direction: 'incoming',
      startTime: Date.now(),
      endTime: Date.now(),
      duration: 0,
      answered: false,
      video: false,
    };
    useCallStore.getState().addCall(record);
    this.showToast('Call rejected');
    if (this.callScreenRef) {
      this.callScreenRef.closeScreen();
    }
  }

  toggleMute() {
    if (!this.localStream) return;
    this.isMuted = !this.isMuted;
    this.localStream.getAudioTracks().forEach(track => track.enabled = !this.isMuted);
    if (this.callScreenRef) {
      this.callScreenRef.setMuted(this.isMuted);
    }
  }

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

  async toggleSpeaker() {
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

  navigateToCallScreen(mode, partnerName) {
    if (navigationRef.isReady()) {
      navigationRef.navigate('Call', {
        mode,
        partnerName,
        callManager: this,
      });
    } else {
      console.warn('Navigation ref not ready, cannot open CallScreen');
    }
  }

  showToast(msg) {
    console.log('[CallManager] Toast:', msg);
  }

  playIncomingSound() {
    console.log('🔔 Incoming call sound');
  }

  stopIncomingSound() {}

  hideIncomingModal() {}

  handleCallSignal(data) {
    const { type, call_id, from, sdp, candidate, from_name, video } = data;

    if (call_id && this.currentCallId && call_id !== this.currentCallId) {
      console.warn('Stale signal ignored', call_id);
      return;
    }

    switch (type) {
      case 'incoming_call':
        if (this.currentCallId) {
          const ws = getWsClient();
          ws.send({ type: 'call_reject', target: from, call_id });
          return;
        }
        this.currentCallId = call_id;
        this.currentPartner = from;
        this.isInitiator = false;
        this.isAudioOnly = !video;
        this._pendingOffer = sdp;

        const record = {
          id: call_id,
          partnerAddress: from,
          partnerName: from_name || from.slice(0, 10),
          direction: 'incoming',
          startTime: Date.now(),
          endTime: null,
          duration: 0,
          answered: false,
          video: video || false,
        };
        useCallStore.getState().addCall(record);
        this._callRecordId = call_id;

        this.playIncomingSound();
        this.navigateToCallScreen('incoming', from_name || from.slice(0, 10));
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

const callManager = new CallManager();
export default callManager;