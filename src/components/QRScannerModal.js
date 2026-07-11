// src/components/QRScannerModal.js
import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Camera, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, typography } from '../styles';
import { parseQRData } from '../utils/QRManager';

export default function QRScannerModal({ visible, onClose, onScan, title = 'Scan QR Code' }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (visible) {
      setScanned(false);
      setError(null);
      if (!permission) {
        requestPermission();
      }
    }
  }, [visible]);

  const handleBarCodeScanned = ({ type, data }) => {
    setScanned(true);
    const address = parseQRData(data);
    if (address) {
      onScan?.(address);
      onClose();
    } else {
      setError('Invalid QR code');
      setTimeout(() => {
        setScanned(false);
        setError(null);
      }, 2000);
    }
  };

  if (!visible) return null;

  if (!permission) {
    return (
      <Modal visible={visible} transparent animationType="slide">
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[styles.text, { marginTop: spacing.md }]}>Requesting camera permission...</Text>
        </View>
      </Modal>
    );
  }

  if (!permission.granted) {
    return (
      <Modal visible={visible} transparent animationType="slide">
        <View style={styles.centered}>
          <Ionicons name="camera-off" size={64} color={colors.danger} />
          <Text style={[styles.text, { color: colors.danger, marginTop: spacing.lg }]}>No camera access</Text>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.container}>
        <Camera
          style={StyleSheet.absoluteFillObject}
          onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
          barcodeScannerSettings={{
            barcodeTypes: ['qr'],
          }}
        />
        <View style={styles.overlay}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color={colors.white} />
            </TouchableOpacity>
          </View>
          <View style={styles.scanFrame} />
          {error && (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
          <Text style={styles.instruction}>Align QR code in the frame</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.black },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: spacing.huge },
  header: {
    position: 'absolute',
    top: spacing.huge,
    left: spacing.xl,
    right: spacing.xl,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  headerTitle: {
    color: colors.white,
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.semibold,
  },
  scanFrame: {
    width: 280,
    height: 280,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: spacing.borderRadiusSmall,
  },
  instruction: {
    position: 'absolute',
    bottom: spacing.huge,
    color: colors.white,
    fontSize: typography.fontSize.lg,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
  },
  text: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
  },
  closeButton: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    backgroundColor: colors.accent,
  },
  closeText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
  },
  errorContainer: {
    position: 'absolute',
    top: spacing.huge + 60,
    backgroundColor: 'rgba(214, 48, 49, 0.9)',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusSmall,
  },
  errorText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
  },
});