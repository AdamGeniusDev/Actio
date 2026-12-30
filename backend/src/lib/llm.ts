import { z } from "zod";

import { MOMENTS_PARSING_SYSTEM_PROMPT, TASK_PARSING_SYSTEM_PROMPT } from "@/constants/llm";
import env from "./env";

// Les tirets insécables du modèle manquent dans les polices de l'app.
const labelSchema = z.string().trim().min(1).transform((label) => label.replace(/[\u2010\u2011]/g, "-"));

const parsedTaskSchema = z.object({
  title: labelSchema,
  iconType: z.enum(["call", "message", "document", "payment", "event", "checklist", "goal"]),
  category: z.enum(["work", "personal", "health"]),
  priority: z.enum(["low", "medium", "high", "critical"]),
  scheduledAt: z.string().refine((date) => !Number.isNaN(Date.parse(date)), "date illisible"),
});

export type ParsedTask = z.infer<typeof parsedTaskSchema>;

const parsedMomentsSchema = z.object({
  moments: z.array(z.object({
    title: labelSchema,
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "heure illisible"),
    days: z.array(z.number().int().min(0).max(6)).transform((days) => [...new Set(days)].sort()),
    items: z.array(z.object({
      label: labelSchema,
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    })).transform((items) => items.slice(0, 5)),
  })).transform((moments) => moments.filter((m) => m.items.length > 0).slice(0, 3)),
});

type RawMoments = z.infer<typeof parsedMomentsSchema>;

/** Un outil et la forme attendue de sa réponse. */
interface Extraction<T> {
  tool: { type: "function"; function: { name: string; description: string; parameters: object } };
  schema: z.ZodType<T>;
}

// tool_choice forcé sur cet outil garantit un JSON conforme au schéma.
const PARSE_TASK_TOOL = {
  type: "function" as const,
  function: {
    name: "create_task",
    description: "Crée une tâche structurée à partir de la demande de l'utilisateur",
    parameters: {
      type: "object" as const,
      properties: {
        title: { type: "string" },
        iconType: { type: "string", enum: ["call", "message", "document", "payment", "event", "checklist", "goal"] },
        category: { type: "string", enum: ["work", "personal", "health"] },
        priority: { type: "string", enum: ["low", "medium", "high", "critical"] },
        scheduledAt: { type: "string", description: "Date ISO 8601 complète" },
      },
      required: ["title", "iconType", "category", "priority", "scheduledAt"],
    },
  },
};

const PARSE_MOMENTS_TOOL = {
  type: "function" as const,
  function: {
    name: "create_moments",
    description: "Enregistre les moments de la journée où l'utilisateur risque d'oublier quelque chose",
    parameters: {
      type: "object" as const,
      properties: {
        moments: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              time: { type: "string", description: "HH:mm sur 24 heures" },
              days: { type: "array", items: { type: "integer" }, description: "0 = dimanche, 1 = lundi, 6 = samedi" },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    day: { type: ["string", "null"], description: "YYYY-MM-DD si un seul jour, sinon null" },
                  },
                  required: ["label", "day"],
                },
              },
            },
            required: ["title", "time", "days", "items"],
          },
        },
      },
      required: ["moments"],
    },
  },
};

const TASK_EXTRACTION: Extraction<ParsedTask> = { tool: PARSE_TASK_TOOL, schema: parsedTaskSchema };
const MOMENTS_EXTRACTION: Extraction<RawMoments> = { tool: PARSE_MOMENTS_TOOL, schema: parsedMomentsSchema };

// ─── Groq LLM — parsing texte → tâche structurée ─────────────────────────────
// gpt-oss-120b : remplaçant conseillé par Groq pour llama-3.3-70b-versatile, retiré
// le 16/08/2026. Prochains retraits : https://console.groq.com/docs/deprecations
// API compatible OpenAI → même structure que l'appel OpenRouter.
// Le second prend le relais si le premier échoue : chaque modèle a sa propre
// limite par minute, partagée par tous les utilisateurs (10 demandes en gratuit).
const GROQ_LLM_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const LLM_TIMEOUT_MS = 12_000;
/** Attente maximale quand tous les modèles ont atteint leur limite. */
const MAX_WAIT_MS = 10_000;

class GroqError extends Error {
  constructor(message: string, readonly retryAfterMs?: number) {
    super(message);
  }
}

type Message = { role: "system" | "user"; content: string };

async function callGroq<T>(messages: Message[], extraction: Extraction<T>): Promise<T> {
  const waits: number[] = [];
  let lastError: unknown;
  for (const model of GROQ_LLM_MODELS) {
    try {
      return await callGroqModel(model, messages, extraction);
    } catch (error) {
      lastError = error;
      if (error instanceof GroqError && error.retryAfterMs !== undefined) waits.push(error.retryAfterMs);
      console.error(`[ia] ${model} a échoué:`, error instanceof Error ? error.message : "erreur inconnue");
    }
  }

  // Limites atteintes partout : on attend la première qui se libère, une seule fois.
  const wait = Math.min(...waits);
  if (waits.length < GROQ_LLM_MODELS.length || wait > MAX_WAIT_MS) throw lastError;
  await new Promise((resolve) => setTimeout(resolve, wait + 300));
  return callGroqModel(GROQ_LLM_MODELS[waits.indexOf(wait)]!, messages, extraction);
}

async function callGroqModel<T>(model: string, messages: Message[], { tool, schema }: Extraction<T>): Promise<T> {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      // Ce modèle réfléchit avant de répondre, et sa réflexion compte dans la limite.
      max_tokens: 1024,
      reasoning_effort: "low",
      messages,
      tools: [tool],
      tool_choice: { type: "function", function: { name: tool.function.name } },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    const seconds = Number(response.headers.get("retry-after") ?? Number.NaN);
    throw new GroqError(
      `Groq LLM error (${response.status}): ${body}`,
      response.status === 429 && Number.isFinite(seconds) ? seconds * 1000 : undefined,
    );
  }

  const data = await response.json() as {
    choices: { message: { tool_calls?: { function: { name: string; arguments: string } }[] } }[];
  };
  const toolCall = data.choices[0]?.message.tool_calls?.find((c) => c.function.name === tool.function.name);
  if (!toolCall) throw new Error("Groq LLM n'a renvoyé aucun appel d'outil exploitable");

  return schema.parse(JSON.parse(toolCall.function.arguments));
}

// Les modèles se trompent en calculant les jours de la semaine : on leur donne
// le calendrier des 8 prochains jours, à la date locale de l'utilisateur.
function upcomingDays(now: string): string {
  const today = new Date(`${now.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(today.getTime())) return "";
  return Array.from({ length: 8 }, (_, i) => {
    const day = new Date(today.getTime() + i * 86_400_000);
    const name = day.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" });
    const note = i === 0 ? " (aujourd'hui)" : i === 1 ? " (demain)" : "";
    return `${name} ${day.toISOString().slice(0, 10)}${note}`;
  }).join(", ");
}

const WEEKDAYS = /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

/**
 * Une alarme déjà passée ne sonnerait jamais : on la reporte à la prochaine
 * occurrence, une semaine plus tard si la demande cite un jour, sinon le lendemain.
 */
export function keepInFuture(scheduledAt: string, now: string, text: string): string {
  const local = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}.*)$/.exec(scheduledAt);
  const nowMs = Date.parse(now);
  if (!local || Number.isNaN(nowMs) || Date.parse(scheduledAt) > nowMs) return scheduledAt;

  const step = WEEKDAYS.test(text) ? 7 : 1;
  const day = new Date(`${local[1]}T12:00:00Z`);
  // Borné : une date très ancienne serait une erreur du modèle, pas un rappel.
  for (let i = 0; i < 400; i++) {
    day.setUTCDate(day.getUTCDate() + step);
    const next = `${day.toISOString().slice(0, 10)}${local[2]}`;
    if (Date.parse(next) > nowMs) return next;
  }
  return scheduledAt;
}

// Stateless : rien n'est persisté avant/après l'appel.
function userMessage(text: string, now: string): Message {
  return { role: "user", content: `Heure actuelle : ${now}\nCalendrier : ${upcomingDays(now)}\nDemande de l'utilisateur : "${text}"` };
}

/** Routine racontée librement → moments à surveiller. */
export async function parseMomentsFromText(text: string, now: string) {
  const { moments } = await callGroq(
    [{ role: "system", content: MOMENTS_PARSING_SYSTEM_PROMPT }, userMessage(text, now)],
    MOMENTS_EXTRACTION,
  );
  // Une date déjà passée ne serait jamais rappelée : la chose revient alors à chaque fois.
  const today = now.slice(0, 10);
  return {
    moments: moments.map((m) => ({
      ...m,
      items: m.items.map(({ label, day }) => ({ label, day: day && day >= today ? day : undefined })),
    })),
  };
}

export async function parseTaskFromText(text: string, now: string): Promise<ParsedTask> {
  const task = await callGroq(
    [{ role: "system", content: TASK_PARSING_SYSTEM_PROMPT }, userMessage(text, now)],
    TASK_EXTRACTION,
  );
  return { ...task, scheduledAt: keepInFuture(task.scheduledAt, now, text) };
}

// ─── Groq Whisper — transcription audio → texte ──────────────────────────────
// large-v3 et non la version turbo : la turbo note toujours 0 en absence de
// parole, et invente alors une phrase sans qu'on puisse le savoir.
const GROQ_WHISPER_MODEL = "whisper-large-v3";

interface WhisperSegment {
  text: string;
  /** Probabilité que le passage ne contienne aucune parole. */
  no_speech_prob: number;
  /** Confiance dans le texte : proche de 0 si sûr, très négatif sinon. */
  avg_logprob: number;
}

/** Silence ou bruit de fond : pas de parole, ou un doute avec un texte peu sûr. */
function isSpeech(segment: WhisperSegment): boolean {
  return segment.no_speech_prob < 0.6 && !(segment.no_speech_prob > 0.2 && segment.avg_logprob < -0.4);
}

/** Rend un texte vide si personne n'a parlé. */
export async function transcribeWithGroqWhisper(audioBase64: string, format: string): Promise<string> {
  const audioBuffer = Buffer.from(audioBase64, "base64");
  const audioBlob   = new Blob([audioBuffer], { type: `audio/${format}` });

  const formData = new FormData();
  formData.append("file", audioBlob, `recording.${format}`);
  formData.append("model", GROQ_WHISPER_MODEL);
  // Le détail par passage permet d'écarter les silences, que Whisper « transcrit »
  // sinon par une phrase inventée (« Thank you. »).
  formData.append("response_format", "verbose_json");

  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: formData,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Groq Whisper error (${response.status}): ${body}`);
  }

  const { text, segments } = (await response.json()) as {
    text: string;
    segments?: WhisperSegment[];
  };
  if (!segments) return text.trim();
  return segments
    .filter(isSpeech)
    .map((segment) => segment.text)
    .join("")
    .trim();
}

// Pipeline audio : 1) transcription Whisper → 2) parsing LLM identique au chemin texte.
// Deux étapes séparées pour fiabilité (pas de modèle multimodal requis).
export async function parseTaskFromAudio(audioBase64: string, format: string, now: string): Promise<ParsedTask> {
  const transcription = await transcribeWithGroqWhisper(audioBase64, format);
  if (!transcription) throw new Error("aucune parole dans l'enregistrement");
  return parseTaskFromText(transcription, now);
}
