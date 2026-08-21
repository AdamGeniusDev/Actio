import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import notifee, { AndroidCategory, AndroidImportance, TriggerType, type TimestampTrigger } from '@notifee/react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound:  true,
    shouldSetBadge:   true,
    shouldShowBanner: true,
    shouldShowList:   true,
  }),
});

const ALARM_CHANNEL_ID = 'actio-alarms';
let androidChannelReady: Promise<void> | null = null;

function ensureAndroidAlarmChannel(): Promise<void> {
  if (!androidChannelReady) {
    androidChannelReady = notifee.createChannel({
      id: ALARM_CHANNEL_ID,
      name: 'Alarmes de tâches',
      importance: AndroidImportance.HIGH,
      vibration: true,
      vibrationPattern: [300, 600, 300, 600],
      sound: 'default',
    }).then(() => undefined);
  }
  return androidChannelReady;
}

export async function scheduleTaskAlarm(
  taskId:      string,
  title:       string,
  scheduledAt: Date,
): Promise<string> {
  // Android seul permet un intent plein écran (USE_FULL_SCREEN_INTENT via
  // notifee) — iOS n'autorise aucune app tierce à ouvrir un écran plein par-
  // dessus le verrouillage sans interaction (réservé à CallKit/VoIP), donc on
  // y garde le chemin expo-notifications standard (notification + son, ouvre
  // l'AlarmOverlay seulement au tap, cf. listener dans app/_layout.tsx).
  if (Platform.OS === 'android') {
    await ensureAndroidAlarmChannel();

    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: scheduledAt.getTime(),
      alarmManager: { allowWhileIdle: true },
    };

    await notifee.createTriggerNotification(
      {
        id: taskId,
        title: "Il est l'heure",
        body: title,
        data: { taskId, type: 'alarm' },
        android: {
          channelId: ALARM_CHANNEL_ID,
          category: AndroidCategory.ALARM,
          importance: AndroidImportance.HIGH,
          pressAction: { id: 'default' },
          fullScreenAction: { id: 'default' },
        },
      },
      trigger,
    );
    return taskId;
  }

  return Notifications.scheduleNotificationAsync({
    content: {
      title: "Il est l'heure",
      body:  title,
      data:  { taskId, type: 'alarm' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: scheduledAt,
    },
  });
}

export async function cancelAlarm(id: string): Promise<void> {
  if (Platform.OS === 'android') {
    await notifee.cancelTriggerNotification(id);
    return;
  }
  await Notifications.cancelScheduledNotificationAsync(id);
}
