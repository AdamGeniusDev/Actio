import { apiClient } from '@/lib/api/client';
import type { DetectedTask } from '@/lib/aiTaskParser';

// ISO 8601 avec offset timezone local, ex: "2026-07-05T21:00:00+01:00".
// Contrairement à toISOString() qui renvoie UTC, ce format donne au LLM
// l'heure réelle de l'utilisateur pour résoudre "dans 1h", "ce soir", etc.
function localNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const abs  = Math.abs(tzMin);
  const tz   = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${tz}`;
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
