import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage } from '@/lib/mmkvStorage';

export type Relationship  = 'family' | 'friend' | 'colleague' | 'other';
export type GarantMode    = 'app' | 'direct';
export type InviteStatus  = 'pending' | 'accepted' | 'declined';

export const DELAY_OPTIONS = [5, 10, 15, 30, 60] as const;
export type DelayMinutes = typeof DELAY_OPTIONS[number];

export interface GarantChannels {
  email:    boolean;
  sms:      boolean;
  whatsapp: boolean;
}

export interface Garant {
  id:                 string;
  mode:               GarantMode;
  firstName:          string;
  lastName:           string;
  email?:             string;        // mode 'app' uniquement
  inviteStatus?:      InviteStatus;  // mode 'app' uniquement
  channels?:          GarantChannels; // mode 'direct' uniquement
  contact?:           string; // téléphone ou email réel pour les canaux actifs (lib/garantNotifications.ts)
  relationship:       Relationship;
  alertDelayMinutes:  DelayMinutes;
  isActive:           boolean; // surveille une tâche en cours actuellement
  photoUrl?:          string;
}

interface GarantsState {
  garants:            Garant[];
  addGarant:          (g: Omit<Garant, 'id' | 'isActive'>) => void;
  updateGarant:       (id: string, patch: Partial<Garant>) => void;
  removeGarant:       (id: string) => void;
  resendInvite:       (id: string) => void;
  setInviteStatus:    (id: string, status: InviteStatus) => void;
}

// 100% local par design — aucune table "garants" côté backend (cf.
// backend/ARCHITECTURE.md). Seule l'alerte programmée pour une tâche
// donnée est synchronisée (stores/tasks.store.ts), jamais la liste des Garants.
export const useGarantsStore = create<GarantsState>()(
  persist(
    (set) => ({
      garants: [],

      addGarant: (g) => set((state) => ({
        garants: [...state.garants, { ...g, id: Date.now().toString(), isActive: false }],
      })),

      updateGarant: (id, patch) => set((state) => ({
        garants: state.garants.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      })),

      removeGarant: (id) => set((state) => ({
        garants: state.garants.filter((g) => g.id !== id),
      })),

      resendInvite: (id) => set((state) => ({
        garants: state.garants.map((g) =>
          g.id === id && g.mode === 'app' ? { ...g, inviteStatus: 'pending' } : g
        ),
      })),

      setInviteStatus: (id, status) => set((state) => ({
        garants: state.garants.map((g) => (g.id === id ? { ...g, inviteStatus: status } : g)),
      })),
    }),
    {
      name: 'actio-garants',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ garants: state.garants }),
      version: 1,
      // v0 → v1 : MOCK_GARANTS était persisté comme données initiales avant
      // le retrait des mocks — purge les anciens IDs factices ('1' à '3')
      // déjà écrits sur l'appareil, sans toucher aux vrais Garants créés
      // depuis (IDs = Date.now().toString(), jamais '1'-'3').
      migrate: (persisted) => {
        const state = persisted as { garants?: Garant[] };
        const MOCK_IDS = new Set(['1', '2', '3']);
        if (Array.isArray(state?.garants)) {
          state.garants = state.garants.filter((g) => !MOCK_IDS.has(g.id));
        }
        return state;
      },
    },
  ),
);
