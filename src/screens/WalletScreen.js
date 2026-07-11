// src/screens/WalletScreen.js
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TextInput,
  Clipboard,
  Animated,
  Easing,
  ScrollView,
  TouchableOpacity,
  Share,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { GlassCard } from '../components/GlassCard';
import { OvalButton } from '../components/OvalButton';
import { GlassModal } from '../components/GlassModal';
import QRCodeDisplay from '../components/QRCodeDisplay';
import { colors, spacing, typography, commonStyles } from '../styles';
import {
  getBalance,
  getGlobalStats,
  getTransactions,
  stake,
  unstake,
  sendCoins,
  getStakingInfo,
} from '../api';
import QRScannerModal from '../components/QRScannerModal';
import { API_BASE_URL } from '../config/constants';
import miningService from '../services/miningService';

const { width: SCREEN_W } = Dimensions.get('window');
const BLOCKCOIN_SATS = 1_000_000;
const AUTO_MINING_KEY = 'autoMining';

// ========== Хелперы для стейкинга ==========
function estimateTimeFromBlock(unlockBlock, currentBlock) {
  const blocksLeft = unlockBlock - currentBlock;
  const avgBlockTimeSeconds = 60;
  const totalMinutes = Math.max(0, Math.floor((blocksLeft * avgBlockTimeSeconds) / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

function calculateStakingData(stakingInfo) {
  const stakes = stakingInfo?.stakes || [];
  const currentBlock = stakingInfo?.current_block || 0;
  const expectedIncome = stakingInfo?.expected_income || 0;

  let totalStaked = 0;
  let weightedTime = 0;
  const nowSec = Date.now() / 1000;

  stakes.forEach(s => {
    totalStaked += s.amount;
    const elapsed = nowSec - (s.start_time || nowSec);
    weightedTime += s.amount * elapsed;
  });

  const avgElapsed = totalStaked > 0 ? weightedTime / totalStaked : 0;
  const years = avgElapsed / (365 * 24 * 3600);
  const apr = years > 0 ? (expectedIncome / totalStaked) / years * 100 : 0;

  return {
    totalStaked,
    expectedIncome,
    apr,
    stakes,
    currentBlock,
  };
}

// ========== Вкладки ==========
const StakingRoute = ({ stakingInfo, onStake, onUnstake, amount, setAmount }) => {
  const data = calculateStakingData(stakingInfo);

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
      <GlassCard style={localStyles.tabCard}>
        <Text style={localStyles.tabTitle}>Stake Management</Text>

        {data.stakes.length === 0 ? (
          <View style={localStyles.emptyState}>
            <Ionicons name="lock-closed-outline" size={40} color={colors.textMuted} style={{ opacity: 0.3 }} />
            <Text style={localStyles.emptyText}>No active stakes</Text>
          </View>
        ) : (
          <>
            <View style={localStyles.infoRow}>
              <View style={[localStyles.iconCircle, { backgroundColor: colors.accentBg }]}>
                <Ionicons name="stats-chart-outline" size={18} color={colors.accent} />
              </View>
              <View style={localStyles.infoBody}>
                <Text style={localStyles.infoLabel}>Total Staked</Text>
                <Text style={localStyles.infoValue}>
                  {(data.totalStaked / BLOCKCOIN_SATS).toFixed(6)}{' '}
                  <Text style={localStyles.infoUnit}>BlockCoin</Text>
                </Text>
              </View>
            </View>

            {data.expectedIncome > 0 && (
              <View style={localStyles.infoRow}>
                <View style={[localStyles.iconCircle, { backgroundColor: colors.successBg }]}>
                  <Ionicons name="gift-outline" size={18} color={colors.success} />
                </View>
                <View style={localStyles.infoBody}>
                  <Text style={localStyles.infoLabel}>Pending Income</Text>
                  <Text style={[localStyles.infoValue, { color: colors.success }]}>
                    {(data.expectedIncome / BLOCKCOIN_SATS).toFixed(6)}{' '}
                    <Text style={localStyles.infoUnit}>BlockCoin</Text>
                  </Text>
                </View>
              </View>
            )}

            {data.apr > 0 && (
              <View style={localStyles.infoRow}>
                <View style={[localStyles.iconCircle, { backgroundColor: colors.warningBg }]}>
                  <Ionicons name="trending-up-outline" size={18} color={colors.warning} />
                </View>
                <View style={localStyles.infoBody}>
                  <Text style={localStyles.infoLabel}>APR</Text>
                  <Text style={[localStyles.infoValue, { color: colors.warning }]}>
                    {data.apr.toFixed(2)}%
                  </Text>
                </View>
              </View>
            )}

            <View style={commonStyles.divider} />

            <Text style={[localStyles.infoLabel, { marginBottom: spacing.sm }]}>Active Stakes</Text>
            {data.stakes.map((s, i) => {
              const timeEst = estimateTimeFromBlock(s.unlock_block, data.currentBlock);
              return (
                <View key={i} style={localStyles.stakeItem}>
                  <View style={localStyles.stakeItemLeft}>
                    <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                    <Text style={localStyles.stakeItemTime}>~{timeEst}</Text>
                  </View>
                  <Text style={localStyles.stakeItemAmount}>
                    {(s.amount / BLOCKCOIN_SATS).toFixed(6)} BC
                  </Text>
                </View>
              );
            })}

            <View style={commonStyles.divider} />
          </>
        )}

        <View style={localStyles.row}>
          <TextInput
            style={[commonStyles.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Amount"
            placeholderTextColor={colors.textMuted}
            value={amount}
            onChangeText={setAmount}
            keyboardType="numeric"
          />
          <OvalButton title="Stake" primary onPress={onStake} />
          <OvalButton
            title="Unstake"
            onPress={onUnstake}
            style={{ borderColor: colors.danger, backgroundColor: colors.dangerBg }}
            textStyle={{ color: colors.danger }}
          />
        </View>
      </GlassCard>
    </ScrollView>
  );
};

const TransferRoute = ({
  sendTo,
  setSendTo,
  sendAmount,
  setSendAmount,
  onSend,
  onScan,
  fee,
  myAddress,
  showQR,
  setShowQR,
  onCopyAddress,
  onShareAddress,
}) => (
  <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
    <GlassCard style={localStyles.tabCard}>
      <Text style={localStyles.tabTitle}>Send BlockCoin</Text>

      <View style={localStyles.row}>
        <TextInput
          style={[commonStyles.input, { flex: 1, marginBottom: 0 }]}
          placeholder="Recipient address (64 hex)"
          placeholderTextColor={colors.textMuted}
          value={sendTo}
          onChangeText={setSendTo}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity style={localStyles.iconBtn} onPress={onScan}>
          <Ionicons name="scan-outline" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <View style={localStyles.row}>
        <TextInput
          style={[commonStyles.input, { flex: 1, marginBottom: 0 }]}
          placeholder="Amount"
          placeholderTextColor={colors.textMuted}
          value={sendAmount}
          onChangeText={setSendAmount}
          keyboardType="numeric"
        />
        <OvalButton title="Send" primary onPress={onSend} />
      </View>

      {fee !== null && (
        <View style={localStyles.feeRow}>
          <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
          <Text style={localStyles.feeText}>
            Fee: {(fee / BLOCKCOIN_SATS).toFixed(6)} BlockCoin
          </Text>
        </View>
      )}
    </GlassCard>

    <GlassCard style={[localStyles.tabCard, { marginTop: spacing.lg }]}>
      <Text style={localStyles.tabTitle}>Receive BlockCoin</Text>

      <View style={localStyles.receiveHeader}>
        <Text style={localStyles.receiveLabel}>Your address</Text>
        <TouchableOpacity style={localStyles.copyBtn} onPress={onCopyAddress}>
          <Ionicons name="copy-outline" size={16} color={colors.accent} />
          <Text style={localStyles.copyBtnText}>Copy</Text>
        </TouchableOpacity>
      </View>

      <View style={localStyles.addressBox}>
        <Text style={localStyles.addressText} selectable>
          {myAddress || 'Loading address...'}
        </Text>
      </View>

      <TouchableOpacity
        style={localStyles.toggleQRBtn}
        onPress={() => setShowQR(!showQR)}
      >
        <Ionicons
          name={showQR ? 'qr-code-outline' : 'expand-outline'}
          size={16}
          color={colors.accent}
        />
        <Text style={localStyles.toggleQRText}>
          {showQR ? 'Hide QR Code' : 'Show QR Code'}
        </Text>
      </TouchableOpacity>

      {showQR && myAddress ? (
        <View style={localStyles.qrBlock}>
          <QRCodeDisplay value={myAddress} size={200} color="#000" backgroundColor="#fff" />
          <View style={localStyles.qrActions}>
            <TouchableOpacity style={localStyles.qrActionBtn} onPress={onShareAddress}>
              <Ionicons name="share-outline" size={18} color={colors.accent} />
              <Text style={localStyles.qrActionText}>Share</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </GlassCard>
  </ScrollView>
);

const HistoryRoute = ({ txs, myAddress }) => (
  <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
    <GlassCard style={localStyles.tabCard}>
      <Text style={localStyles.tabTitle}>Transaction History</Text>

      {txs.length === 0 ? (
        <View style={localStyles.emptyState}>
          <Ionicons name="receipt-outline" size={48} color={colors.textMuted} style={{ opacity: 0.35 }} />
          <Text style={localStyles.emptyText}>No transactions yet</Text>
        </View>
      ) : (
        txs.map((tx, i) => {
          const config = {
            reward: { label: 'Lottery Reward', sign: '+', icon: 'trophy-outline', color: colors.warning, bg: colors.warningBg },
            fee: { label: 'Fee', sign: '-', icon: 'cash-outline', color: colors.danger, bg: colors.dangerBg },
            transfer: { label: '', sign: '', icon: 'swap-horizontal', color: colors.accent, bg: colors.accentBg },
            block_reward: { label: 'Block Reward', sign: '+', icon: 'cube-outline', color: colors.accent, bg: colors.accentBg },
            stake: { label: 'Stake', sign: '-', icon: 'lock-closed-outline', color: colors.accent, bg: colors.accentBg },
            unstake: { label: 'Unstake', sign: '+', icon: 'lock-open-outline', color: colors.success, bg: colors.successBg },
            airdrop: { label: 'Airdrop', sign: '+', icon: 'gift-outline', color: colors.warning, bg: colors.warningBg },
            message_fee: { label: 'Message Fee', sign: '-', icon: 'chatbubble-outline', color: colors.danger, bg: colors.dangerBg },
            staking_reward: { label: 'Staking Reward', sign: '+', icon: 'pulse-outline', color: colors.success, bg: colors.successBg },
          };

          let cfg = config[tx.type] || config.transfer;
          let addressInfo = '';

          if (tx.type === 'transfer') {
            if (tx.sender === myAddress) {
              cfg = { ...cfg, label: 'Sent', sign: '-', icon: 'arrow-up-circle-outline', color: colors.danger, bg: colors.dangerBg };
              addressInfo = '→ ' + (tx.recipient?.slice(0, 10) + '...' + tx.recipient?.slice(-4) || '');
            } else {
              cfg = { ...cfg, label: 'Received', sign: '+', icon: 'arrow-down-circle-outline', color: colors.success, bg: colors.successBg };
              addressInfo = '← ' + (tx.sender?.slice(0, 10) + '...' + tx.sender?.slice(-4) || '');
            }
          }

          const amount = (tx.amount / BLOCKCOIN_SATS).toFixed(6);
          const time = tx.timestamp ? new Date(tx.timestamp * 1000).toLocaleString() : '';

          return (
            <View key={i} style={localStyles.txRow}>
              <View style={[localStyles.txIcon, { backgroundColor: cfg.bg }]}>
                <Ionicons name={cfg.icon} size={20} color={cfg.color} />
              </View>
              <View style={localStyles.txBody}>
                <Text style={localStyles.txType}>{cfg.label}</Text>
                {addressInfo ? <Text style={localStyles.txAddr} numberOfLines={1}>{addressInfo}</Text> : null}
                <Text style={localStyles.txTime}>{time}</Text>
              </View>
              <Text style={[localStyles.txAmount, { color: cfg.sign === '+' ? colors.success : colors.danger }]}>
                {cfg.sign}{amount}
              </Text>
            </View>
          );
        })
      )}
    </GlassCard>
  </ScrollView>
);

const NetworkRoute = ({ stats }) => {
  const items = [
    { icon: 'layers-outline', label: 'Total Supply', value: ((stats.total_supply || 0) / BLOCKCOIN_SATS).toFixed(6) + ' BC' },
    { icon: 'infinite-outline', label: 'Remaining to mine', value: stats.remaining_supply !== null ? (stats.remaining_supply / BLOCKCOIN_SATS).toFixed(6) + ' BC' : '∞' },
    { icon: 'people-outline', label: 'Staking Pool', value: ((stats.staking_pool_balance || 0) / BLOCKCOIN_SATS).toFixed(6) + ' BC' },
    { icon: 'chatbox-outline', label: 'Message Fee', value: ((stats.message_fee || 0) / BLOCKCOIN_SATS).toFixed(6) + ' BC' },
    { icon: 'cube-outline', label: 'Block Reward', value: ((stats.block_reward || 0) / BLOCKCOIN_SATS).toFixed(6) + ' BC' },
    { icon: 'options-outline', label: 'Difficulty', value: stats.difficulty || 0 },
    { icon: 'albums-outline', label: 'Total Blocks', value: stats.total_blocks || 0 },
    { icon: 'pie-chart-outline', label: 'Total Staked', value: ((stats.total_staked || 0) / BLOCKCOIN_SATS).toFixed(6) + ' BC' },
    { icon: 'trending-up-outline', label: 'Staking Fee Ratio', value: ((stats.staking_fee_ratio || 0) * 100).toFixed(1) + '%' },
  ];

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
      <GlassCard style={localStyles.tabCard}>
        <Text style={localStyles.tabTitle}>Network Statistics</Text>
        {items.map((item, i) => (
          <View key={i} style={localStyles.netRow}>
            <View style={localStyles.netIconBox}>
              <Ionicons name={item.icon} size={16} color={colors.accent} />
            </View>
            <Text style={localStyles.netLabel}>{item.label}</Text>
            <Text style={localStyles.netValue}>{item.value}</Text>
          </View>
        ))}
      </GlassCard>
    </ScrollView>
  );
};

// ========== Основной компонент ==========
export default function WalletScreen() {
  const [balance, setBalance] = useState(0);
  const [stats, setStats] = useState({});
  const [txs, setTxs] = useState([]);
  const [stakingInfo, setStakingInfo] = useState({});
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('');
  const [sendTo, setSendTo] = useState('');
  const [sendAmount, setSendAmount] = useState('');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [activeTab, setActiveTab] = useState('staking');
  const [myAddress, setMyAddress] = useState('');
  const [fee, setFee] = useState(null);
  const [showQR, setShowQR] = useState(false);

  const [isMining, setIsMining] = useState(false);
  const [miningProgress, setMiningProgress] = useState(0);
  const [miningStatus, setMiningStatus] = useState('Click to start mining');
  const [miningHashRate, setMiningHashRate] = useState(0);
  const [miningEta, setMiningEta] = useState(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const isMiningRef = useRef(false);

  useEffect(() => {
    isMiningRef.current = isMining;
  }, [isMining]);

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    ).start();
    Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bal = await getBalance();
      setBalance(bal.balance / BLOCKCOIN_SATS);
      const st = await getGlobalStats();
      setStats(st);
      const tx = await getTransactions();
      setTxs(tx.transactions || []);
      const staking = await getStakingInfo();
      setStakingInfo(staking);
      const addr = await AsyncStorage.getItem('userAddress');
      if (addr) setMyAddress(addr);
      await refreshFeeDisplay();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
    setLoading(false);
  }, []);

  const softRefresh = useCallback(async () => {
    try {
      const bal = await getBalance();
      setBalance(bal.balance / BLOCKCOIN_SATS);
      const st = await getGlobalStats();
      setStats(st);
      const tx = await getTransactions();
      setTxs(tx.transactions || []);
      const staking = await getStakingInfo();
      setStakingInfo(staking);
    } catch (e) {
      // silent fail
    }
  }, []);

  const refreshFeeDisplay = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/wallet/config`);
      if (res.ok) {
        const cfg = await res.json();
        setFee(cfg.transfer_fee || 0);
      }
    } catch (e) {
      console.warn('Failed to fetch fee', e);
    }
  };

  const handleStake = async () => {
    if (!amount) return Alert.alert('Enter amount');
    const amt = Math.floor(parseFloat(amount) * BLOCKCOIN_SATS);
    await stake(amt);
    loadData();
    loadStakingInfo();
  };

  const handleUnstake = async () => {
    await unstake();
    loadData();
    loadStakingInfo();
  };

  const loadStakingInfo = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/wallet/staking/info`);
      if (res.ok) {
        const data = await res.json();
        setStakingInfo(data);
      }
    } catch (e) {
      console.warn('Failed to load staking info', e);
    }
  };

  const handleSend = async () => {
    if (!sendTo || !sendAmount) return Alert.alert('Fill all fields');
    const addr = sendTo.trim().toLowerCase();
    if (addr.length !== 64 || !/^[a-f0-9]{64}$/.test(addr)) {
      return Alert.alert('Invalid address', 'Enter a valid 64-character hex address');
    }
    const amt = Math.floor(parseFloat(sendAmount) * BLOCKCOIN_SATS);
    if (isNaN(amt) || amt <= 0) return Alert.alert('Invalid amount');
    await sendCoins(addr, amt);
    loadData();
    setSendTo('');
    setSendAmount('');
  };

  const handleCopyAddress = async () => {
    const addr = await AsyncStorage.getItem('userAddress');
    if (addr) {
      Clipboard.setString(addr);
      Alert.alert('Copied', 'Address copied to clipboard');
    }
  };

  const handleShareAddress = async () => {
    const addr = await AsyncStorage.getItem('userAddress');
    if (!addr) return;
    try {
      await Share.share({ message: addr, title: 'My BlockCoin Address' });
    } catch (e) {
      if (e.name !== 'AbortError') console.error(e);
    }
  };

  // WebSocket: перезапуск майнинга при new_block
  useEffect(() => {
    const { getWsClient } = require('../shared/rn_core');
    const ws = getWsClient();

    if (!ws) {
      console.warn('[WalletScreen] WebSocket client not found, new_block notifications disabled');
      const checkInterval = setInterval(() => {
        const client = getWsClient();
        if (client) {
          clearInterval(checkInterval);
          attachNewBlockListener(client);
        }
      }, 1000);
      setTimeout(() => clearInterval(checkInterval), 30000);
      return;
    }

    attachNewBlockListener(ws);

    function attachNewBlockListener(client) {
      const handleMessage = (data) => {
        if (data?.type === 'new_block' && isMiningRef.current) {
          miningService.restartMining();
        }
      };

      if (client.ws && client.ws.addEventListener) {
        const listener = (event) => {
          try {
            const data = JSON.parse(event.data);
            handleMessage(data);
          } catch {}
        };
        client.ws.addEventListener('message', listener);
        return () => client.ws.removeEventListener('message', listener);
      }

      if (client.onMessage !== undefined) {
        const original = client.onMessage;
        client.onMessage = (payload) => {
          if (typeof original === 'function') original(payload);
          handleMessage(payload);
        };
        return () => {
          client.onMessage = original;
        };
      }
    }
  }, [loadData, loadStakingInfo]);

  // Колбэки майнинга
  useEffect(() => {
    miningService.setCallbacks({
      onProgress: ({ progress, maxIter, hashrate, eta, percent }) => {
        setMiningProgress(percent);
        setMiningHashRate(hashrate);
        setMiningEta(eta);
        setMiningStatus(`Hashing… ${Math.floor(progress / 1000)}k / ${Math.floor(maxIter / 1000)}k`);
      },
      onBlockFound: (result) => {
        Alert.alert('🎉 Block mined!', `+${(result.reward || 0) / BLOCKCOIN_SATS} BlockCoin`);
        softRefresh();
        setMiningStatus('Block found! Restarting...');
        setMiningProgress(0);
        setMiningHashRate(0);
        setMiningEta(null);
        setTimeout(() => {
          setMiningStatus('Starting…');
          miningService.startMining();
        }, 2000);
      },
      onError: (error) => {
        Alert.alert('Mining Error', error.message);
        setMiningStatus('Error: ' + error.message);
        setIsMining(false);
        AsyncStorage.setItem(AUTO_MINING_KEY, 'false');
      },
      onStopped: () => {
        if (!isMiningRef.current) {
          setMiningStatus('Stopped');
          setMiningProgress(0);
          setMiningHashRate(0);
          setMiningEta(null);
          setIsMining(false);
          AsyncStorage.setItem(AUTO_MINING_KEY, 'false');
        } else {
          console.log('⏭️ [WalletScreen] onSkipped: restart in progress, ignoring');
        }
      },
    });
  }, [loadData, loadStakingInfo]);

  const startMining = () => {
    if (isMining) return;
    setIsMining(true);
    isMiningRef.current = true;
    AsyncStorage.setItem(AUTO_MINING_KEY, 'true');
    setMiningStatus('Starting…');
    setMiningProgress(0);
    miningService.startMining();
  };

  const stopMining = () => {
    setIsMining(false);
    isMiningRef.current = false;
    AsyncStorage.setItem(AUTO_MINING_KEY, 'false');
    miningService.stopMining();
  };

  useEffect(() => {
    loadData();
    loadStakingInfo();
  }, [loadData]);

  const tabs = [
    { key: 'staking', title: 'Staking' },
    { key: 'transfer', title: 'Transfer' },
    { key: 'history', title: 'History' },
    { key: 'network', title: 'Network' },
  ];

  const renderContent = () => {
    switch (activeTab) {
      case 'staking':
        return <StakingRoute stakingInfo={stakingInfo} onStake={handleStake} onUnstake={handleUnstake} amount={amount} setAmount={setAmount} />;
      case 'transfer':
        return (
          <TransferRoute
            sendTo={sendTo}
            setSendTo={setSendTo}
            sendAmount={sendAmount}
            setSendAmount={setSendAmount}
            onSend={handleSend}
            onScan={() => setScannerVisible(true)}
            fee={fee}
            myAddress={myAddress}
            showQR={showQR}
            setShowQR={setShowQR}
            onCopyAddress={handleCopyAddress}
            onShareAddress={handleShareAddress}
          />
        );
      case 'history':
        return <HistoryRoute txs={txs} myAddress={myAddress} />;
      case 'network':
        return <NetworkRoute stats={stats} />;
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <View style={localStyles.loader}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={localStyles.loaderText}>Loading wallet…</Text>
      </View>
    );
  }

  return (
    <Animated.View style={[localStyles.root, { opacity: fadeAnim }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={localStyles.scroll}>
        {/* BALANCE CARD */}
        <GlassCard style={localStyles.balanceCard}>
          <Text style={localStyles.balanceTitle}>Total Balance</Text>
          <Text style={localStyles.balanceAmount}>{balance.toFixed(6)}</Text>
          <Text style={localStyles.balanceCoin}>BlockCoin</Text>

          <View style={commonStyles.divider} />

          <View style={localStyles.balanceRow}>
            <View style={localStyles.balanceLeft}>
              <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
              <Text style={localStyles.balanceLabel}>Staked:</Text>
            </View>
            <Text style={localStyles.balanceValue}>
              {((stakingInfo.stakes?.reduce((sum, s) => sum + (s.amount || 0), 0) || 0) / BLOCKCOIN_SATS).toFixed(6)} BC
            </Text>
          </View>

          <View style={localStyles.balanceRow}>
            <View style={localStyles.balanceLeft}>
              <Ionicons name="wifi-outline" size={14} color={colors.textMuted} />
              <Text style={localStyles.balanceLabel}>Network:</Text>
            </View>
            <Text style={[localStyles.balanceValue, { color: colors.success }]}>● Connected</Text>
          </View>
        </GlassCard>

        {/* MINING CARD */}
        <GlassCard style={localStyles.miningCard}>
          <View style={localStyles.miningHeader}>
            <Text style={localStyles.miningTitle}>Mining</Text>
            <Animated.View
              style={[
                localStyles.miningBadge,
                {
                  backgroundColor: isMining ? colors.successBg : 'rgba(255,255,255,0.05)',
                  borderColor: isMining ? colors.success : colors.glassBorder,
                  transform: [{ scale: isMining ? pulseAnim : 1 }],
                },
              ]}
            >
              <View style={[localStyles.pulseDot, { backgroundColor: isMining ? colors.success : colors.textMuted }]} />
              <Text style={{ color: isMining ? colors.success : colors.textMuted, fontSize: typography.fontSize.sm, fontWeight: typography.fontWeight.semibold }}>
                {isMining ? 'Active' : 'Waiting'}
              </Text>
            </Animated.View>
          </View>

          <Text style={localStyles.miningStatus}>{miningStatus}</Text>

          <View style={localStyles.miningStats}>
            <View style={localStyles.statBox}>
              <Text style={localStyles.statLabel}>HASH RATE</Text>
              <Text style={localStyles.statValue}>
                {isMining && miningHashRate > 0 ? miningHashRate.toLocaleString() : '—'} h/s
              </Text>
            </View>
            <View style={localStyles.statBox}>
              <Text style={localStyles.statLabel}>ETA</Text>
              <Text style={localStyles.statValue}>
                {isMining && miningEta !== null && miningEta !== Infinity
                  ? (miningEta / 60).toFixed(1) + ' min'
                  : '—'}
              </Text>
            </View>
          </View>

          <View style={localStyles.progressTrack}>
            <View style={[localStyles.progressFill, { width: `${miningProgress}%` }]} />
          </View>

          <View style={localStyles.miningActions}>
            <TouchableOpacity
              style={[localStyles.mineBtn, localStyles.mineStart, isMining && localStyles.mineDisabled]}
              onPress={startMining}
              disabled={isMining}
            >
              <Text style={localStyles.mineStartText}>Start Mining</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[localStyles.mineBtn, localStyles.mineStop, !isMining && localStyles.mineDisabled]}
              onPress={stopMining}
              disabled={!isMining}
            >
              <Text style={localStyles.mineStopText}>Stop</Text>
            </TouchableOpacity>
          </View>
        </GlassCard>

        {/* TABS */}
        <View style={localStyles.tabsNav}>
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[localStyles.tabBtn, activeTab === tab.key && localStyles.tabBtnActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[localStyles.tabBtnText, activeTab === tab.key && localStyles.tabBtnTextActive]}>
                {tab.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* CONTENT */}
        {renderContent()}
      </ScrollView>

      <QRScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScan={(addr) => {
          setSendTo(addr);
          setScannerVisible(false);
        }}
        title="Scan recipient QR"
      />
    </Animated.View>
  );
}

// ========== ЛОКАЛЬНЫЕ СТИЛИ (только уникальные) ==========
const localStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  scroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
  },
  loaderText: {
    color: colors.textMuted,
    marginTop: spacing.md,
    fontSize: typography.fontSize.md,
  },

  // BALANCE
  balanceCard: {
    padding: spacing.xl,
    borderRadius: spacing.borderRadius,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  balanceTitle: {
    fontSize: typography.fontSize.sm,
    textTransform: 'uppercase',
    color: colors.textMuted,
    letterSpacing: typography.letterSpacing.wide,
    fontWeight: typography.fontWeight.bold,
    marginBottom: spacing.sm,
  },
  balanceAmount: {
    fontSize: typography.fontSize.giant,
    fontWeight: typography.fontWeight.extrabold,
    color: colors.textMain,
    lineHeight: 48,
  },
  balanceCoin: {
    color: colors.accent,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    marginTop: spacing.xs,
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  balanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  balanceLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  balanceValue: {
    color: colors.textMain,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.sm,
  },

  // MINING
  miningCard: {
    padding: spacing.xl,
    borderRadius: spacing.borderRadius,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  miningHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  miningTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: colors.textMain,
  },
  miningBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: spacing.borderRadiusFull,
    borderWidth: 1,
    gap: spacing.xs,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  miningStatus: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.lg,
    fontWeight: typography.fontWeight.medium,
  },
  miningStats: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.bgDark,
    padding: spacing.md,
    borderRadius: spacing.borderRadiusSmall,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  statLabel: {
    fontSize: typography.fontSize.xs,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: typography.letterSpacing.wide,
    marginBottom: spacing.xs,
  },
  statValue: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.bold,
    color: colors.textMain,
  },
  progressTrack: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: spacing.borderRadiusFull,
    overflow: 'hidden',
    marginBottom: spacing.lg,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
    borderRadius: spacing.borderRadiusFull,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
  },
  miningActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  mineBtn: {
    flex: 1,
    paddingVertical: spacing.lg,
    borderRadius: spacing.borderRadiusFull,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mineStart: {
    backgroundColor: colors.accent,
    shadowColor: colors.accentGlow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  mineStartText: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.base,
  },
  mineStop: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  mineStopText: {
    color: colors.danger,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.base,
  },
  mineDisabled: {
    opacity: 0.35,
  },

  // TABS
  tabsNav: {
    flexDirection: 'row',
    marginBottom: spacing.lg,
    backgroundColor: colors.bgSecondary,
    padding: spacing.xs,
    borderRadius: spacing.borderRadiusFull,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    gap: spacing.xs,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderRadius: spacing.borderRadiusFull,
    backgroundColor: 'transparent',
  },
  tabBtnActive: {
    backgroundColor: colors.accent,
    shadowColor: colors.accentGlow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 4,
  },
  tabBtnText: {
    color: colors.textMuted,
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.sm,
  },
  tabBtnTextActive: {
    color: colors.white,
  },

  // TAB CONTENT
  tabCard: {
    padding: spacing.xl,
    borderRadius: spacing.borderRadius,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  tabTitle: {
    color: colors.textMain,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    marginBottom: spacing.lg,
  },

  // FORMS
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: spacing.borderRadiusFull,
    backgroundColor: colors.accentBg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  feeText: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },

  // STAKING
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: spacing.borderRadiusSmall,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBody: {
    flex: 1,
  },
  infoLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    textTransform: 'uppercase',
    letterSpacing: typography.letterSpacing.wide,
    marginBottom: spacing.xs,
  },
  infoValue: {
    color: colors.textMain,
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },
  infoUnit: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.normal,
  },
  stakeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.bgDark,
    borderRadius: spacing.borderRadiusSmall,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  stakeItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stakeItemTime: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  stakeItemAmount: {
    color: colors.textMain,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.sm,
  },

  // RECEIVE
  receiveHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  receiveLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.sm,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentBg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  copyBtnText: {
    color: colors.accent,
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.sm,
  },
  addressBox: {
    backgroundColor: colors.bgDark,
    padding: spacing.lg,
    borderRadius: spacing.borderRadiusSmall,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    marginBottom: spacing.md,
  },
  addressText: {
    color: colors.textMain,
    fontFamily: 'monospace',
    fontSize: typography.fontSize.sm,
    lineHeight: 18,
  },
  toggleQRBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: spacing.borderRadiusFull,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.accentBg,
  },
  toggleQRText: {
    color: colors.accent,
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.md,
  },
  qrBlock: {
    alignItems: 'center',
    marginTop: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: spacing.borderRadius,
  },
  qrActions: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  qrActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadiusFull,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.accentBg,
  },
  qrActionText: {
    color: colors.accent,
    fontWeight: typography.fontWeight.semibold,
    fontSize: typography.fontSize.sm,
  },

  // TRANSACTIONS
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.huge,
  },
  emptyText: {
    color: colors.textMuted,
    marginTop: spacing.md,
    fontSize: typography.fontSize.md,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  txIcon: {
    width: 42,
    height: 42,
    borderRadius: spacing.borderRadiusSmall,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  txBody: {
    flex: 1,
    marginRight: spacing.sm,
  },
  txType: {
    color: colors.textMain,
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
  txAddr: {
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
    marginTop: spacing.xs,
    fontFamily: 'monospace',
  },
  txTime: {
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
    marginTop: spacing.xs,
  },
  txAmount: {
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.md,
  },

  // NETWORK
  netRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
  netIconBox: {
    width: 32,
    alignItems: 'center',
    marginRight: spacing.sm,
  },
  netLabel: {
    color: colors.textMuted,
    fontSize: typography.fontSize.md,
    flex: 1,
  },
  netValue: {
    color: colors.textMain,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.md,
    fontFamily: 'monospace',
  },
});