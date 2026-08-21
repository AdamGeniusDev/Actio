import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Linking, Vibration } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  withSequence,
  runOnJS,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Phone, Video, Check, ChevronDown } from 'lucide-react-native';

import { Shadows, Animation } from '@/constants/theme';
import { GlowBackground, type GlowBlobConfig } from '@/components/ui/GlowBackground';
import { SnoozeSheet, type SnoozeSheetHandle } from '@/components/tasks/SnoozeSheet';
import { useAlarmStore } from '@/stores/alarm.store';
import { useTaskById, useTasksStore } from '@/stores/tasks.store';
import { useAuthStore } from '@/stores/auth.store';
import { useNotificationSettingsStore, PRESET_SOUND_IDS, type PresetSoundId } from '@/stores/notificationSettings.store';
import { ICON_TYPE_ICON, ICON_TYPE_COLOR, buildActionUrl } from '@/utils/taskAction.utils';
import { dateUtils } from '@/utils/date.utils';

const ALARM_SOUND_FILES: Record<PresetSoundId, number> = {
  classic: require('@/assets/sounds/alarm-classic.mp3'),
  soft:    require('@/assets/sounds/alarm-soft.mp3'),
  digital: require('@/assets/sounds/alarm-digital.mp3'),
};

function isPresetSoundId(id: string): id is PresetSoundId {
  return (PRESET_SOUND_IDS as readonly string[]).includes(id);
}

// ─── Lueurs ──────────────────────────────────────────────────────────────────
function getAlarmGlowBlobs(width: number, height: number): GlowBlobConfig[] {
  return [
    { id: 'alarm1', color: '#C86400', size: 680, peakOpacity: 0.38, top: -240, left: -200, rangeX: 20, rangeY: 16, duration: 9200 },
    { id: 'alarm2', color: '#E07200', size: 480, peakOpacity: 0.30, top: height * 0.56, left: width - 180, rangeX: 26, rangeY: 28, duration: 11000 },
  ];
}

const SWIPE_DISMISS_THRESHOLD = 120;
const ALARM_DURATION_MS = 120_000; // 2 minutes

export function AlarmOverlay() {
  const { t }     = useTranslation('task');
  const { state, config, dismiss, snooze } = useAlarmStore();
  const task        = useTaskById(config?.taskId);
  const completeTask = useTasksStore((s) => s.completeTask);
  const snoozeTask   = useTasksStore((s) => s.snoozeTask);

  const snoozeSheetRef = useRef<SnoozeSheetHandle>(null);
  const [now, setNow]  = useState(() => new Date());

  // ── Sonnerie ────────────────────────────────────────────────────────────────
  const isPro            = useAuthStore((s) => s.user?.isPro ?? false);
  const alarmSoundId     = useNotificationSettingsStore((s) => s.alarmSoundId);
  const persistentAlarm  = useNotificationSettingsStore((s) => s.persistentAlarm);
  const customSounds     = useNotificationSettingsStore((s) => s.customSounds);
  const vibrationEnabled = useNotificationSettingsStore((s) => s.vibrationEnabled);

  const soundSource = useMemo(() => {
    if (isPresetSoundId(alarmSoundId)) return ALARM_SOUND_FILES[alarmSoundId];
    const custom = customSounds.find((s) => s.uri === alarmSoundId);
    return custom ? { uri: custom.uri } : ALARM_SOUND_FILES.classic;
  }, [alarmSoundId, customSounds]);

  const alarmPlayer = useAudioPlayer(soundSource);

  // Son + vibration + auto-dismiss
  useEffect(() => {
    if (state !== 'ringing') {
      try { alarmPlayer.pause(); } catch {}
      try { alarmPlayer.seekTo(0); } catch {}
      Vibration.cancel();
      return;
    }

    const loopForever = isPro && persistentAlarm;

    setAudioModeAsync({
      shouldPlayInBackground: true,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});

    alarmPlayer.loop = true;
    try { alarmPlayer.seekTo(0); } catch {}
    try { alarmPlayer.play(); } catch {}

    // Vibration — patron d'alarme répété (off/on en ms)
    if (vibrationEnabled) {
      Vibration.vibrate([0, 600, 300, 600, 300, 600, 800], true);
    }

    // Après 2 min : stoppe son + vibration + ferme l'overlay automatiquement
    let stopTimeout: ReturnType<typeof setTimeout> | null = null;
    if (!loopForever) {
      stopTimeout = setTimeout(() => {
        try { alarmPlayer.pause(); } catch {}
        Vibration.cancel();
        dismiss();
      }, ALARM_DURATION_MS);
    }

    return () => {
      if (stopTimeout) clearTimeout(stopTimeout);
      setAudioModeAsync({ shouldPlayInBackground: false }).catch(() => {});
      try { alarmPlayer.pause(); } catch {}
      try { alarmPlayer.seekTo(0); } catch {}
      Vibration.cancel();
    };
  // dismiss est une action Zustand stable — pas dans les deps intentionnellement
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, isPro, persistentAlarm, vibrationEnabled, alarmPlayer]);

  // Horloge en direct
  useEffect(() => {
    if (state !== 'ringing') return;
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, [state]);

  // ── Animations ──────────────────────────────────────────────────────────────
  const translateY = useSharedValue(0);
  const shakeX     = useSharedValue(0);

  // Shake — 3 oscillations rapides toutes les ~3s pour imiter une vraie alarme
  useEffect(() => {
    if (state !== 'ringing') {
      shakeX.value = withTiming(0, { duration: 100 });
      return;
    }
    shakeX.value = withRepeat(
      withSequence(
        withTiming(-10, { duration: 55 }),
        withTiming( 10, { duration: 55 }),
        withTiming(- 7, { duration: 50 }),
        withTiming(  7, { duration: 50 }),
        withTiming(- 3, { duration: 40 }),
        withTiming(  3, { duration: 40 }),
        withTiming(  0, { duration: 30 }),
        withTiming(  0, { duration: 2700 }), // pause entre chaque salve
      ),
      -1,
      false,
    );
    return () => { shakeX.value = withTiming(0, { duration: 100 }); };
  }, [state, shakeX]);

  function handleIgnore() { dismiss(); }

  const pan = useMemo(
    () => Gesture.Pan()
      .onUpdate((e) => { translateY.value = Math.max(0, e.translationY); })
      .onEnd(() => {
        if (translateY.value > SWIPE_DISMISS_THRESHOLD) {
          translateY.value = withTiming(800, { duration: 200 }, () => runOnJS(handleIgnore)());
        } else {
          translateY.value = withSpring(0, Animation.spring.snappy);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // translateY (swipe) + translateX (shake) combinés dans un seul style animé
  const mainStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { translateX: shakeX.value },
    ],
    opacity: 1 - Math.min(translateY.value / 400, 0.6),
  }));

  if (state !== 'ringing' || !task || !config) return null;

  const Icon           = ICON_TYPE_ICON[task.iconType];
  const iconColor      = ICON_TYPE_COLOR[task.iconType];
  const isVideoMeeting = task.iconType === 'event' && !!task.action;

  function handleQuickSnooze(minutes: number) {
    const newTime = dayjs(task!.scheduledAt).add(minutes, 'minute').toISOString();
    snoozeTask(task!.id, newTime);
    snooze();
    dismiss();
  }

  function handleComplete() {
    completeTask(task!.id);
    dismiss();
  }

  async function handlePrimaryAction() {
    if (!task!.action) return;
    try { await Linking.openURL(buildActionUrl(task!.action)); } catch {}
  }

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <GlowBackground blobs={getAlarmGlowBlobs} />

      <GestureDetector gesture={pan}>
        <Animated.View style={[mainStyle, { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }]}>

          {/* ── Icône standalone ──────────────────────────────────────────── */}
          <View style={{
            width: 72, height: 72, borderRadius: 36,
            backgroundColor: 'rgba(13, 21, 32, 0.80)',
            alignItems: 'center', justifyContent: 'center',
            marginBottom: 18,
            borderWidth: 1, borderColor: 'rgba(42, 69, 96, 0.6)',
          }}>
            <Icon size={28} color={iconColor} strokeWidth={1.8} />
          </View>

          {/* ── Titre ─────────────────────────────────────────────────────── */}
          <Text numberOfLines={2} style={{
            fontFamily: 'SpaceGrotesk-Bold', fontSize: 20,
            color: '#FF6B1A', textAlign: 'center',
            marginBottom: 6, lineHeight: 26,
          }}>
            {task.title}
          </Text>

          {/* ── Date ──────────────────────────────────────────────────────── */}
          <Text style={{
            fontFamily: 'Inter-Medium', fontSize: 12,
            color: '#4A6480', textTransform: 'uppercase',
            letterSpacing: 2, textAlign: 'center', marginBottom: 28,
          }}>
            {dayjs(now).format('dddd D MMMM YYYY')}
          </Text>

          {/* ── Heure — Space Grotesk Bold ────────────────────────────────── */}
          <Text style={{
            fontFamily: 'SpaceGrotesk-Bold', fontSize: 82,
            color: '#FFFFFF', letterSpacing: -3, marginBottom: 36, lineHeight: 88,
          }}>
            {dateUtils.formatTime(now.toISOString())}
          </Text>

          {/* ── Action principale ─────────────────────────────────────────── */}
          {task.action && (
            <Pressable onPress={handlePrimaryAction} style={{ width: '100%', marginBottom: 12 }}>
              <View style={[{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 10, borderRadius: 18, height: 58, backgroundColor: '#FF6B1A',
              }, Shadows.accent]}>
                {isVideoMeeting
                  ? <Video  size={20} color="#FFFFFF" strokeWidth={2} />
                  : <Phone  size={20} color="#FFFFFF" strokeWidth={2} />}
                <Text style={{ fontFamily: 'Inter-Bold', fontSize: 16, color: '#FFFFFF' }}>
                  {task.action.label}
                </Text>
              </View>
            </Pressable>
          )}

          {/* ── C'est fait ! — transparent + bordure verte ────────────────── */}
          <Pressable onPress={handleComplete} style={{
            width: '100%', height: 58, borderRadius: 18, marginBottom: 18,
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
            backgroundColor: 'rgba(16, 185, 129, 0.10)',
            borderWidth: 1.5, borderColor: 'rgba(16, 185, 129, 0.32)',
          }}>
            <Check size={20} color="#10B981" strokeWidth={2.5} />
            <Text style={{ fontFamily: 'Inter-Bold', fontSize: 16, color: '#10B981' }}>
              {`${t('alarm.done')}`}
            </Text>
          </Pressable>

          {/* ── Snooze : +5min / +15min / Demain ─────────────────────────── */}
          {config.snoozeCount < config.maxSnooze && (
            <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginBottom: 28 }}>
              {[5, 15].map((m) => (
                <Pressable
                  key={m}
                  onPress={() => handleQuickSnooze(m)}
                  onLongPress={() => snoozeSheetRef.current?.present(task.id)}
                  style={{
                    flex: 1, alignItems: 'center', justifyContent: 'center',
                    borderRadius: 50, paddingVertical: 13,
                    backgroundColor: 'rgba(13, 21, 32, 0.70)',
                    borderWidth: 1, borderColor: '#1E3048',
                  }}
                >
                  <Text style={{ fontFamily: 'Inter-SemiBold', fontSize: 14, color: '#8BA3BE' }}>
                    +{m}min
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => handleQuickSnooze(60 * 14)}
                onLongPress={() => snoozeSheetRef.current?.present(task.id)}
                style={{
                  flex: 1, alignItems: 'center', justifyContent: 'center',
                  borderRadius: 50, paddingVertical: 13,
                  backgroundColor: 'rgba(13, 21, 32, 0.70)',
                  borderWidth: 1, borderColor: '#1E3048',
                }}
              >
                <Text style={{ fontFamily: 'Inter-SemiBold', fontSize: 14, color: '#8BA3BE' }}>
                  {t('snooze.tomorrow')}
                </Text>
              </Pressable>
            </View>
          )}

          {/* ── Ignorer ───────────────────────────────────────────────────── */}
          <Pressable onPress={handleIgnore}>
            <Text style={{ fontFamily: 'Inter-Medium', fontSize: 14, color: '#4A6480', textDecorationLine: 'underline' }}>
              {t('alarm.ignore')}
            </Text>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 }}>
            <ChevronDown size={14} color="#3A5470" strokeWidth={2} />
            <Text style={{ fontFamily: 'Inter-Medium', fontSize: 11, color: '#3A5470', textTransform: 'uppercase', letterSpacing: 3 }}>
              {t('alarm.swipeHint')}
            </Text>
          </View>

        </Animated.View>
      </GestureDetector>

      <SnoozeSheet ref={snoozeSheetRef} />
    </View>
  );
}
