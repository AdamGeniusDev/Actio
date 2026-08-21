import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage } from '@/lib/mmkvStorage';

export type TimeFormat = '24h' | '12h';

interface LocalePrefsState {
  timeFormat:    TimeFormat;
  setTimeFormat: (v: TimeFormat) => void;
}

export const useLocalePrefsStore = create<LocalePrefsState>()(
  persist(
    (set) => ({
      timeFormat: '24h',
      setTimeFormat: (v) => set({ timeFormat: v }),
    }),
    {
      name:    'locale-prefs-storage',
      storage: createJSONStorage(() => mmkvStorage),
    },
  ),
);
