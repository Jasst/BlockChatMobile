// src/store/callStore.js
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const useCallStore = create(
  persist(
    (set, get) => ({
      calls: [],
      addCall: (call) =>
        set((state) => ({
          calls: [call, ...state.calls],
        })),
      updateCall: (id, updates) =>
        set((state) => ({
          calls: state.calls.map((c) =>
            c.id === id ? { ...c, ...updates } : c
          ),
        })),
      clearCalls: () => set({ calls: [] }),
    }),
    {
      name: 'call-history',
      storage: {
        getItem: (name) => AsyncStorage.getItem(name).then(JSON.parse),
        setItem: (name, value) => AsyncStorage.setItem(name, JSON.stringify(value)),
        removeItem: (name) => AsyncStorage.removeItem(name),
      },
    }
  )
);