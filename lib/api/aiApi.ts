import { apiClient } from '@/lib/api/client';
import type { DetectedTask } from '@/lib/aiTaskParser';

// Construit une chaîne datetime locale avec offset timezone explicite,
// ex: "2026-07-05T21:00:00+01:00 (samedi 5 juillet 2026, 21:00)".
// L'ISO UTC pur (new Date().toISOString()) peut tromper le LLM sur les
// expressions relatives ("dans 1h") si l'utilisateur est en UTC+N.
function localNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const abs  = Math.abs(tzMin);
  const tz   = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  const iso  = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${tz}`;
  const label = d.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `${iso} (${label})`;
}

export const aiApi = {
  async parseTaskFromText(text: string): Promise<DetectedTask> {
    const { data } = await apiClient.post<DetectedTask>('/api/ai/parse-task', {
      text,
      now: localNow(),
    });
    return data;
  },

  async parseTaskFromAudio(audioBase64: string, format: string): Promise<DetectedTask> {
    const { data } = await apiClient.post<DetectedTask>('/api/ai/parse-task-audio', {
      audioBase64,
      format,
      now: localNow(),
    });
    return data;
  },

  // Transcription Whisper uniquement — sans parsing LLM.
  async transcribeAudio(audioBase64: string, format: string): Promise<string> {
    const { data } = await apiClient.post<{ text: string }>('/api/ai/transcribe-audio', {
      audioBase64,
      format,
    });
    return data.text;
  },
};
