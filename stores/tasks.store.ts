import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import dayjs from 'dayjs';
import { mmkvStorage } from '@/lib/mmkvStorage';

import { scheduleTaskAlarm, cancelAlarm } from '@/lib/notifications';
import { notificationsApi } from '@/lib/api/notificationsApi';
import { resolveChannelAndContact, buildAlertMessage } from '@/lib/garantNotifications';
import { syncLocationReminders } from '@/lib/geofencing';
import { useGarantsStore } from '@/stores/garants.store';
import { useAuthStore } from '@/stores/auth.store';
import { useUIStore } from '@/stores/ui.store';
import { useAlarmStore } from '@/stores/alarm.store';
import type { Task, CreateTaskDTO, UpdateTaskDTO, TaskRecurrence } from '@/types/task.types';

function getNextOccurrence(scheduledAt: string, recurrence: TaskRecurrence): string {
  const d = dayjs(scheduledAt);
  switch (recurrence) {
    case 'daily':    return d.add(1, 'day').toISOString();
    case 'weekly':   return d.add(1, 'week').toISOString();
    case 'monthly':  return d.add(1, 'month').toISOString();
    case 'weekdays': {
      let next = d.add(1, 'day');
      while (next.day() === 0 || next.day() === 6) next = next.add(1, 'day');
      return next.toISOString();
    }
  }
}

interface TasksState {
  tasks:        Task[];
  addTask:      (dto: CreateTaskDTO) => Task;
  updateTask:   (id: string, patch: UpdateTaskDTO) => void;
  removeTask:   (id: string) => void;
  completeTask: (id: string) => void;
  snoozeTask:   (id: string, newScheduledAt: string) => void;
}

// IDs notifee (système OS) et timeouts JS (foreground) par tâche, en mémoire.
const scheduledAlarmIds  = new Map<string, string>();
const scheduledTimeouts  = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleJsTimeout(task: Task) {
  const existing = scheduledTimeouts.get(task.id);
  if (existing) { clearTimeout(existing); scheduledTimeouts.delete(task.id); }

  if (!task.scheduledAt) return; // tâche à lieu : pas d'heure à programmer

  const msUntilAlarm = new Date(task.scheduledAt).getTime() - Date.now();
  if (msUntilAlarm <= 0) return;

  const id = setTimeout(() => {
    scheduledTimeouts.delete(task.id);
    useAlarmStore.getState().ring(task.id);
  }, msUntilAlarm);
  scheduledTimeouts.set(task.id, id);
}

// Une tâche par lieu n'a pas d'heure fixe : son déclenchement passe par le
// geofencing (lib/geofencing.ts), pas par une alarme programmée.
function syncAlarmForTask(task: Task) {
  const previousId = scheduledAlarmIds.get(task.id);
  if (previousId) {
    cancelAlarm(previousId).catch(() => {});
    scheduledAlarmIds.delete(task.id);
  }

  if (task.reminderMode === 'location' || task.status === 'completed' || !task.scheduledAt) {
    const t = scheduledTimeouts.get(task.id);
    if (t) { clearTimeout(t); scheduledTimeouts.delete(task.id); }
    return;
  }

  scheduleTaskAlarm(task.id, task.title, new Date(task.scheduledAt))
    .then((notifId) => { if (notifId) scheduledAlarmIds.set(task.id, notifId); })
    .catch(() => {});

  scheduleJsTimeout(task);
}

function clearAlarmForTask(taskId: string) {
  const previousId = scheduledAlarmIds.get(taskId);
  if (previousId) {
    cancelAlarm(previousId).catch(() => {});
    scheduledAlarmIds.delete(taskId);
  }
  const t = scheduledTimeouts.get(taskId);
  if (t) { clearTimeout(t); scheduledTimeouts.delete(taskId); }
}

// Recalcule et réenregistre la liste COMPLÈTE des zones surveillées auprès
// de l'OS — à appeler après chaque changement du store. Best-effort : une
// permission refusée affiche un toast plutôt que de faire planter l'app.
function syncGeofences() {
  const tasks = useTasksStore.getState().tasks;
  syncLocationReminders(tasks).catch((err: Error) => {
    if (!err.message.startsWith('location_permission_denied')) {
      console.warn('[geofencing] échec de synchro', err);
      return;
    }
    const reason = err.message.split(':')[1];
    const messages: Record<string, string> = {
      foreground: "Active la localisation pour utiliser les rappels de lieu",
      background: "Autorise « Toujours » dans les réglages pour que les rappels de lieu fonctionnent app fermée",
      notifications: "Active les notifications pour recevoir tes rappels",
    };
    useUIStore.getState().addToast({
      message: messages[reason] ?? "Impossible d'activer les rappels de lieu",
      type: 'error',
    });
  });
}

// Best-effort, asynchrone, après l'écriture locale — une panne réseau ne
// bloque jamais l'app, mais l'alerte n'est alors simplement jamais
// programmée (pas de file de réessai pour l'instant).
async function syncGarantNotification(task: Task) {
  const setNotificationId = useTasksStore.getState()._setNotificationId;

  // Une tâche à lieu n'a pas d'heure fixe : impossible de programmer une
  // alerte Garant à l'avance côté backend. Si un garant est défini, l'alerte
  // est envoyée immédiatement au moment du franchissement de zone — voir
  // notifyGarantIfNeeded() dans lib/geofencing.ts.
  if (task.reminderMode === 'location') {
    if (task.notificationId) {
      await notificationsApi.cancel(task.notificationId).catch(() => {});
      setNotificationId(task.id, undefined);
    }
    return;
  }

  if (!task.garantId || task.status === 'completed' || !task.scheduledAt) {
    if (task.notificationId) {
      await notificationsApi.cancel(task.notificationId).catch(() => {});
      setNotificationId(task.id, undefined);
    }
    return;
  }

  const garant = useGarantsStore.getState().garants.find((g) => g.id === task.garantId);
  const resolved = garant ? resolveChannelAndContact(garant) : null;

  if (!garant || !resolved) {
    useUIStore.getState().addToast({
      message: "Impossible de programmer l'alerte Garant pour cette tâche (contact manquant).",
      type: 'warning',
    });
    return;
  }

  const userFirstName = useAuthStore.getState().user?.firstName ?? 'Quelqu\'un';
  const message = buildAlertMessage(task.title, userFirstName);

  try {
    if (task.notificationId) {
      await notificationsApi.update(task.notificationId, { scheduledAt: task.scheduledAt, message });
    } else {
      const created = await notificationsApi.create({
        clientTaskId: task.id,
        garantContact: resolved.contact,
        channel: resolved.channel,
        message,
        scheduledAt: task.scheduledAt,
      });
      setNotificationId(task.id, created.id);
    }
  } catch {
    useUIStore.getState().addToast({
      message: "L'alerte Garant n'a pas pu être synchronisée (vérifiez votre connexion).",
      type: 'warning',
    });
  }
}

// Les tâches restent 100% locales (architecture local-first) — seule
// l'alerte Garant associée est synchronisée (syncGarantNotification), et
// seule la liste des zones geofencées est réenregistrée auprès de l'OS
// (syncGeofences).
export const useTasksStore = create<TasksState & { _setNotificationId: (taskId: string, notificationId: string | undefined) => void }>()(
  persist(
    (set) => ({
      tasks: [],

      _setNotificationId: (taskId, notificationId) => set((state) => ({
        tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, notificationId } : t)),
      })),

      addTask: (dto) => {
        const now = new Date().toISOString();
        const task: Task = {
          ...dto,
          id:        Date.now().toString(),
          status:    'pending',
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({ tasks: [...state.tasks, task] }));
        syncAlarmForTask(task);
        syncGarantNotification(task).catch(() => {});
        syncGeofences();
        return task;
      },

      updateTask: (id, patch) => set((state) => {
        const tasks = state.tasks.map((t) =>
          t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t,
        );
        const updated = tasks.find((t) => t.id === id);
        if (updated) {
          syncAlarmForTask(updated);
          syncGarantNotification(updated).catch(() => {});
          syncGeofences();
        }
        return { tasks };
      }),

      removeTask: (id) => {
        clearAlarmForTask(id);
        const task = useTasksStore.getState().tasks.find((t) => t.id === id);
        if (task?.notificationId) {
          notificationsApi.cancel(task.notificationId).catch(() => {});
        }
        set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id) }));
        syncGeofences();
      },

      completeTask: (id) => {
        clearAlarmForTask(id);
        set((state) => {
          const now = new Date().toISOString();
          const tasks = state.tasks.map((t) =>
            t.id === id
              ? { ...t, status: 'completed' as const, completedAt: now, updatedAt: now }
              : t,
          );
          const completed = tasks.find((t) => t.id === id);
          if (completed) syncGarantNotification(completed).catch(() => {});

          // Tâche récurrente : créer automatiquement la prochaine occurrence.
          // La récurrence suppose une heure fixe — une tâche à lieu n'en a pas.
          if (completed?.recurrence && completed.scheduledAt) {
            const nextScheduledAt = getNextOccurrence(completed.scheduledAt, completed.recurrence);
            const nextTask: Task = {
              ...completed,
              id:             Date.now().toString(),
              status:         'pending',
              scheduledAt:    nextScheduledAt,
              completedAt:    undefined,
              notificationId: undefined,
              createdAt:      now,
              updatedAt:      now,
            };
            syncAlarmForTask(nextTask);
            syncGarantNotification(nextTask).catch(() => {});
            const nextTasks = [...tasks, nextTask];
            syncGeofences();
            return { tasks: nextTasks };
          }

          syncGeofences();
          return { tasks };
        });
      },

      snoozeTask: (id, newScheduledAt) => set((state) => {
        const tasks = state.tasks.map((t) =>
          t.id === id
            ? { ...t, status: 'snoozed' as const, scheduledAt: newScheduledAt, updatedAt: new Date().toISOString() }
            : t,
        );
        const updated = tasks.find((t) => t.id === id);
        if (updated) {
          syncAlarmForTask(updated);
          syncGarantNotification(updated).catch(() => {});
        }
        return { tasks };
      }),
    }),
    {
      name:    'actio-tasks',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ tasks: state.tasks }),
      version: 1,
      migrate: (persisted) => {
        const state = persisted as { tasks?: Task[] };
        const MOCK_IDS = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
        if (Array.isArray(state?.tasks)) {
          state.tasks = state.tasks.filter((t) => !MOCK_IDS.has(t.id));
        }
        return state;
      },
      // Après rechargement depuis MMKV (redémarrage app) : reschedule les
      // timeouts JS pour les tâches à heure, et réenregistre les zones
      // geofencées auprès de l'OS pour les tâches à lieu. Les triggers
      // notifee survivent au redémarrage sans intervention — seuls les
      // setTimeout JS et les zones geofencées doivent être réarmés.
      onRehydrateStorage: () => (state) => {
        if (!state?.tasks) return;
        for (const task of state.tasks) {
          if (task.status === 'completed' || task.reminderMode === 'location') continue;
          scheduleJsTimeout(task);
        }
        syncGeofences();
      },
    },
  ),
);

export function useTaskById(id: string | undefined): Task | undefined {
  return useTasksStore((s) => (id ? s.tasks.find((t) => t.id === id) : undefined));
}