import '@/lib/i18n';
// Doit être importé avant tout rendu React pour enregistrer onBackgroundEvent
import '@/lib/alarmBackground';
import '@/lib/geofencing';
import '@/lib/notifications';
import { consumePendingAlarm } from '@/lib/alarmBackground';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PortalHost } from '@rn-primitives/portal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import '@/global.css';
import { NAV_THEME } from '@/constants/theme';
import { queryClient } from '@/lib/queryClient';
import { ToastHost } from '@/components/ui/Toast';
import { AlarmOverlay } from '@/components/alarm/AlarmOverlay';
import { SessionGate } from '@/components/auth/SessionGate';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import * as Notifications from 'expo-notifications';
import notifee, { EventType } from '@notifee/react-native';
import { useAlarmStore } from '@/stores/alarm.store';

// Appelé au niveau module — garde le splash visible pendant le chargement
SplashScreen.preventAutoHideAsync();

function ringFromAlarmData(data: unknown) {
  const { taskId, type } = (data ?? {}) as { taskId?: string; type?: string };
  if (type === 'alarm' && taskId) useAlarmStore.getState().ring(taskId);
}

// iOS — les alarmes sont programmées via expo-notifications (cf.
// lib/notifications.ts) ; capte le tap sur la notification et réveille
// l'AlarmOverlay avec la bonne tâche, même si l'app était fermée.
function useAlarmNotificationListener() {
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      ringFromAlarmData(response.notification.request.content.data);
    });
    return () => sub.remove();
  }, []);
}

// Android — trois cas à couvrir :
//  1. App au premier plan → onForegroundEvent(DELIVERED) → ring()
//  2. App en arrière-plan → onBackgroundEvent(DELIVERED) dans alarmBackground.ts
//     écrit dans MMKV → AppState 'active' ici lit MMKV → ring()
//  3. App tuée, relancée par tap ou full-screen intent → getInitialNotification() → ring()
function useAlarmNotifeeListener() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    // Cas 3 — app lancée par notification ou intent plein écran
    notifee.getInitialNotification().then((initial) => {
      if (initial) ringFromAlarmData(initial.notification.data);
    });

    // Cas 2 — alarme sonnée en arrière-plan et stockée dans MMKV
    const taskId = consumePendingAlarm();
    if (taskId) useAlarmStore.getState().ring(taskId);

    // Cas 2 bis — retour au premier plan après full-screen intent ou manuelle
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const pending = consumePendingAlarm();
      if (pending) useAlarmStore.getState().ring(pending);
    });

    // Cas 1 — app déjà au premier plan
    const foregroundSub = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS || type === EventType.DELIVERED) {
        ringFromAlarmData(detail.notification?.data);
      }
    });

    return () => {
      appStateSub.remove();
      foregroundSub();
    };
  }, []);
}

export default function RootLayout() {
  useAlarmNotificationListener();
  useAlarmNotifeeListener();
  const [loaded, error] = useFonts({
    'ClashDisplay-Bold':     require('../assets/fonts/ClashDisplay-Bold.otf'),
    'SpaceGrotesk-Bold':     require('../assets/fonts/SpaceGrotesk-Bold.ttf'),
    'SpaceGrotesk-Medium':   require('../assets/fonts/SpaceGrotesk-Medium.ttf'),
    'SpaceGrotesk-Regular':  require('../assets/fonts/SpaceGrotesk-Regular.ttf'),
    'Inter-Regular':         require('../assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium':          require('../assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold':        require('../assets/fonts/Inter-SemiBold.ttf'),
    'Inter-Bold':            require('../assets/fonts/Inter-Bold.ttf'),
    'Inter-Light':           require('../assets/fonts/Inter-Light.ttf'),
    'Inter-Thin':            require('../assets/fonts/Inter-Thin.ttf'),
    'Inter-ExtraLight':      require('../assets/fonts/Inter-ExtraLight.ttf'),
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // Garde le splash screen tant que les polices ne sont pas prêtes
  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* statusBarTranslucent / navigationBarTranslucent / preserveEdgeToEdge :
          forcés explicitement car l'auto-détection de react-native-edge-to-edge
          par KeyboardProvider est connue pour échouer sur certains appareils
          Android (cf. issues #1181 / #615 du repo keyboard-controller), ce qui
          désactive le edge-to-edge et fait réapparaître des barres système
          opaques en plus de casser le calcul de hauteur du clavier. */}
      <KeyboardProvider
        statusBarTranslucent
        navigationBarTranslucent
        preserveEdgeToEdge
      >
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <BottomSheetModalProvider>
              <ThemeProvider value={NAV_THEME.dark}>
                <StatusBar style="light" />
                <Stack screenOptions={{ headerShown: false ,contentStyle: { backgroundColor: '#080D14' } }} />
                <SessionGate />
                <AlarmOverlay />
                <ToastHost />
                <PortalHost />
              </ThemeProvider>
            </BottomSheetModalProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}