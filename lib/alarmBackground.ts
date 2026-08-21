/**
 * Enregistré au niveau MODULE — avant tout rendu React.
 *
 * Quand l'alarme sonne et que l'app est en arrière-plan (ou tuée) :
 *   onBackgroundEvent(DELIVERED) → écrit le taskId dans MMKV
 *   → AppState 'active' dans _layout.tsx lit MMKV → ring()
 *
 * Le import de ce fichier en tête de _layout.tsx suffit à enregistrer
 * le handler avant que React démarre.
 */
import { Platform } from 'react-native';
import notifee, { EventType } from '@notifee/react-native';
import { createMMKV } from 'react-native-mmkv';

const storage = createMMKV({ id: 'actio-alarm-queue' });
const KEY = 'pendingAlarmTaskId';

/** Lit et efface le taskId en attente (atomique). */
export function consumePendingAlarm(): string | undefined {
  const taskId = storage.getString(KEY);
  if (taskId) storage.remove(KEY);
  return taskId ?? undefined;
}

if (Platform.OS === 'android') {
  notifee.onBackgroundEvent(async ({ type, detail }) => {
    if (type !== EventType.DELIVERED) return;
    const data = detail.notification?.data as { taskId?: string; type?: string } | undefined;
    if (data?.type === 'alarm' && data?.taskId) {
      storage.set(KEY, data.taskId);
    }
  });
}
