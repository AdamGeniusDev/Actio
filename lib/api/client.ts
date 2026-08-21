import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { CONFIG } from '@/constants/config';
import { useAuthStore } from '@/stores/auth.store';

// Forme uniforme côté UI, quelle que soit l'origine (réseau, timeout, backend).
export class ApiError extends Error {
  readonly status: number;
  readonly errors?: string[];

  constructor(message: string, status: number, errors?: string[]) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export const apiClient = axios.create({
  baseURL: CONFIG.api.baseUrl,
  timeout: CONFIG.api.timeout,
  headers: { 'content-type': 'application/json' },
  // Empêche le module réseau natif (OkHttp sur Android) de stocker/renvoyer
  // les Set-Cookie reçus — l'app n'utilise que le Bearer token, jamais de
  // cookie (cf. interceptor ci-dessous pour le détail du problème).
  withCredentials: false,
});

// Relit le store à chaque requête plutôt qu'un état caché par un composant.
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  // Android/OkHttp garde un cookie-jar par défaut et renvoie automatiquement
  // tout Set-Cookie reçu (ex: après un sign-up email) — contrairement à
  // l'hypothèse "RN n'a pas de cookie jar". On n'utilise que le Bearer token,
  // jamais les cookies ; un Cookie sans Origin (cas natif normal) déclenche
  // la protection CSRF de better-auth (403 MISSING_OR_NULL_ORIGIN).
  config.headers.delete('Cookie');
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    // Le plugin bearer de better-auth renvoie un token renouvelé sur
    // chaque réponse authentifiée, pas seulement au login.
    const renewedToken = response.headers['set-auth-token'];
    if (renewedToken && typeof renewedToken === 'string') {
      useAuthStore.getState().setToken(renewedToken);
    }
    return response;
  },
  (error: AxiosError<{ message?: string; status?: number; errors?: string[] }>) => {
    if (!error.response) {
      return Promise.reject(new ApiError(
        error.code === 'ECONNABORTED'
          ? 'La requête a expiré, vérifie ta connexion.'
          : 'Impossible de contacter le serveur, vérifie ta connexion.',
        0,
      ));
    }

    const { status, data } = error.response;

    // Déconnexion globale ici ; la navigation réagit à isAuthenticated ailleurs.
    if (status === 401) {
      useAuthStore.getState().logout();
    }

    return Promise.reject(new ApiError(
      data?.message ?? 'Une erreur est survenue.',
      status,
      data?.errors,
    ));
  },
);
