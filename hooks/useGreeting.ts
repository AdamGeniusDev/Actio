import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuthStore } from '@/stores/auth.store';

/**
 * Salutation de la page d'accueil — varie selon l'heure locale et utilise
 * le vrai prénom de l'utilisateur connecté.
 */
export function useGreeting(): string {
  const { t } = useTranslation('home');
  const firstName = useAuthStore((s) => s.user?.firstName ?? s.user?.name);

  return useMemo(() => {
    const hour = new Date().getHours();
    const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    return t(`greeting_${period}`, { name: firstName ?? '' });
  }, [t, firstName]);
}
