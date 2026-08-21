import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import type { Task } from '@/types/task.types';

export const GEOFENCE_TASK = 'actio-location-reminders';

// Doit être défini au niveau module (pas dans un composant) — l'OS peut
// relancer l'app en tâche de fond, sans aucun écran, juste pour exécuter ce
// handler. S'il était caché dans un composant qui ne se monte jamais dans ce
// mode-là, il ne s'exécuterait jamais.
TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[geofencing] erreur task manager', error);
    return;
  }
  const { eventType, region } = data as {
    eventType: Location.GeofencingEventType;
    region: Location.LocationRegion;
  };

  const isArrival   = eventType === Location.GeofencingEventType.Enter && region.notifyOnEnter;
  const isDeparture = eventType === Location.GeofencingEventType.Exit && region.notifyOnExit;
  if (!isArrival && !isDeparture) return;

  const taskId = region.identifier as string;
  await fireLocalNotification(taskId);
  await notifyGarantIfNeeded(taskId);
});

async function fireLocalNotification(taskId: string) {
  // Import dynamique : évite un cycle de dépendances au chargement du
  // module (tasks.store.ts importe aussi ce fichier).
  const { useTasksStore } = await import('@/stores/tasks.store');
  const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
  if (!task || !task.location) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: task.title,
      body: task.location.triggerOn === 'arrive'
        ? `Rappel — arrivé·e à ${task.location.label}`
        : `Rappel — parti·e de ${task.location.label}`,
      data: { taskId, type: 'location_reminder' },
    },
    trigger: null, // affichage immédiat
  });
}

// Filet de sécurité Garant pour les tâches à lieu — plus faible que pour les
// tâches à heure fixe : il dépend que le téléphone soit en vie et connecté
// au moment du franchissement, puisque le backend n'a aucun moyen de savoir
// à l'avance quand ce franchissement aura lieu. Best-effort, aucun retry.
async function notifyGarantIfNeeded(taskId: string) {
  const { useTasksStore } = await import('@/stores/tasks.store');
  const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
  if (!task || !task.garantId) return;

  const { useGarantsStore } = await import('@/stores/garants.store');
  const { useAuthStore } = await import('@/stores/auth.store');
  const { notificationsApi } = await import('@/lib/api/notificationsApi');
  const { resolveChannelAndContact, buildAlertMessage } = await import('@/lib/garantNotifications');

  const garant = useGarantsStore.getState().garants.find((g) => g.id === task.garantId);
  const resolved = garant ? resolveChannelAndContact(garant) : null;
  if (!garant || !resolved) return;

  const userFirstName = useAuthStore.getState().user?.firstName ?? 'Quelqu\'un';
  const message = buildAlertMessage(task.title, userFirstName);

  try {
    await notificationsApi.create({
      clientTaskId: task.id,
      garantContact: resolved.contact,
      channel: resolved.channel,
      message,
      scheduledAt: new Date().toISOString(), // immédiat — pas de délai à programmer
    });
  } catch {
    // Best-effort, cohérent avec syncGarantNotification dans tasks.store.ts.
  }
}

export type LocationPermissionResult =
  | { granted: true }
  | { granted: false; reason: 'foreground' | 'background' | 'notifications' };

// Demande la permission "Toujours" — à appeler UNIQUEMENT au moment où
// l'utilisateur crée/modifie une tâche à lieu, jamais à l'onboarding.
export async function requestLocationReminderPermissions(): Promise<LocationPermissionResult> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return { granted: false, reason: 'foreground' };

  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return { granted: false, reason: 'background' };

  const notif = await Notifications.requestPermissionsAsync();
  if (notif.status !== 'granted') return { granted: false, reason: 'notifications' };

  return { granted: true };
}

// Remplace TOUJOURS l'intégralité des zones surveillées — expo-location ne
// permet pas d'ajouter une seule zone sans re-fournir toutes les autres.
export async function syncLocationReminders(allTasks: Task[]) {
  const locationTasks = allTasks.filter(
    (t): t is Task & { location: NonNullable<Task['location']> } =>
      t.reminderMode === 'location' && !!t.location && t.status === 'pending'
  );

  if (locationTasks.length === 0) {
    const isActive = await TaskManager.isTaskRegisteredAsync(GEOFENCE_TASK);
    if (isActive) await Location.stopGeofencingAsync(GEOFENCE_TASK);
    return;
  }

  const permissionResult = await requestLocationReminderPermissions();
  if (!permissionResult.granted) {
    throw new Error(`location_permission_denied:${permissionResult.reason}`);
  }

  await Location.startGeofencingAsync(
    GEOFENCE_TASK,
    locationTasks.map((t) => ({
      identifier: t.id,
      latitude: t.location.latitude,
      longitude: t.location.longitude,
      radius: t.location.radiusMeters,
      notifyOnEnter: t.location.triggerOn === 'arrive',
      notifyOnExit: t.location.triggerOn === 'leave',
    }))
  );
}