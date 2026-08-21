// Module natif — nécessite un build development (pas Expo Go). Setup :
// Client ID Google (backend/ARCHITECTURE.md "SSO Google") +
// EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID + iosUrlScheme dans app.json + expo prebuild.
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';

let configured = false;

function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    offlineAccess: false,
  });
  configured = true;
}

export interface GoogleIdToken {
  token: string;
  accessToken?: string;
}

// null = annulé par l'utilisateur (pas une erreur à afficher).
export async function signInWithGoogle(): Promise<GoogleIdToken | null> {
  ensureConfigured();

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Une fois authentifié une première fois, le SDK garde une session native
    // active et signIn() renvoie alors silencieusement le même compte sans
    // jamais réafficher le sélecteur. On force la déconnexion native avant
    // chaque tentative pour que l'utilisateur puisse toujours choisir/changer
    // de compte — sans effet sur la session app elle-même (token/cookie),
    // gérée séparément par better-auth.
    await GoogleSignin.signOut().catch(() => {});
    const result = await GoogleSignin.signIn();

    if (result.type !== 'success' || !result.data.idToken) {
      if (__DEV__) {
        console.error('[googleAuth] signIn sans idToken exploitable :', JSON.stringify(result));
      }
      return null;
    }

    // accessToken vient d'un appel séparé ; best-effort, optionnel côté serveur.
    let accessToken: string | undefined;
    try {
      const tokens = await GoogleSignin.getTokens();
      accessToken = tokens.accessToken;
    } catch {
      accessToken = undefined;
    }

    return { token: result.data.idToken, accessToken };
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) {
      return null;
    }
    if (__DEV__) {
      console.error('[googleAuth] signInWithGoogle a échoué :', isErrorWithCode(error) ? error.code : error, error);
    }
    throw error;
  }
}
