/**
 * Plugin Expo Config — ajoute les entrées AndroidManifest requises par notifee
 * que son propre plugin ne pouvait pas ajouter (erreur "Unexpected token typeof").
 *
 * Entrées ajoutées :
 *  • Permissions : VIBRATE, WAKE_LOCK (les autres sont dans app.json directement)
 *  • NotifeeBootReceiver  : rescheduler les alarmes après redémarrage
 *  • NotifeeForegroundService : requis pour onBackgroundEvent + alarmes bg
 */
const { withAndroidManifest } = require('@expo/config-plugins');

function ensurePermission(manifest, name) {
  if (!manifest['uses-permission']) manifest['uses-permission'] = [];
  const exists = manifest['uses-permission'].some(
    (p) => p.$?.['android:name'] === name,
  );
  if (!exists) manifest['uses-permission'].push({ $: { 'android:name': name } });
}

function ensureReceiver(app, receiver) {
  if (!app.receiver) app.receiver = [];
  const exists = app.receiver.some(
    (r) => r.$?.['android:name'] === receiver.$['android:name'],
  );
  if (!exists) app.receiver.push(receiver);
}

function ensureService(app, service) {
  if (!app.service) app.service = [];
  const exists = app.service.some(
    (s) => s.$?.['android:name'] === service.$['android:name'],
  );
  if (!exists) app.service.push(service);
}

module.exports = function withNotifeeAndroid(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const app      = manifest.application[0];

    // Permissions supplémentaires notifee
    ensurePermission(manifest, 'android.permission.VIBRATE');
    ensurePermission(manifest, 'android.permission.WAKE_LOCK');

    // Receiver — rescheduler les alarmes AlarmManager après redémarrage du téléphone
    ensureReceiver(app, {
      $: {
        'android:name':     'io.invertase.notifee.NotifeeBootReceiver',
        'android:enabled':  'true',
        'android:exported': 'true',
      },
      'intent-filter': [{
        action: [
          { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
          { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
        ],
      }],
    });

    // Service foreground — requis pour onBackgroundEvent et la lecture des
    // alarmes trigger quand l'app est en arrière-plan ou tuée
    ensureService(app, {
      $: {
        'android:name':        'io.invertase.notifee.NotifeeForegroundService',
        'android:exported':    'false',
        'android:stopWithTask': 'false',
      },
    });

    return config;
  });
};
