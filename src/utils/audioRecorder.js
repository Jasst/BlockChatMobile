// src/utils/audioRecorder.js
import { Audio } from 'expo-av';

// Состояние записи (рекомендую хранить не глобально, а в хуке, но для простоты сделаем как класс)
class AudioRecorder {
  constructor() {
    this.recording = null;
    this.isRecording = false;
  }

  async start() {
    // Запрашиваем разрешения
    const { status } = await Audio.requestPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Microphone permission denied');
    }

    // Настраиваем аудиорежим (для записи и воспроизведения)
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });

    this.recording = new Audio.Recording();
    await this.recording.prepareToRecordAsync(Audio.RECORDING_OPTIONS_PRESET_HIGH_QUALITY);
    await this.recording.startAsync();
    this.isRecording = true;
  }

  async stop() {
    if (!this.recording || !this.isRecording) {
      throw new Error('No active recording');
    }
    await this.recording.stopAndUnloadAsync();
    const uri = this.recording.getURI();
    this.isRecording = false;
    this.recording = null;
    return uri; // возвращаем URI файла
  }
}

export default new AudioRecorder(); // синглтон