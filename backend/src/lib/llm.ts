import { TASK_PARSING_SYSTEM_PROMPT } from "@/constants/llm";
import env from "./env";

export interface ParsedTask {
  title: string;
  iconType: "call" | "message" | "document" | "payment" | "event" | "checklist" | "goal";
  category: "work" | "personal" | "health";
  priority: "low" | "medium" | "high" | "critical";
  scheduledAt: string;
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

// ─── Groq LLM — parsing texte → tâche structurée ─────────────────────────────
// gpt-oss-120b : remplaçant conseillé par Groq pour llama-3.3-70b-versatile, retiré
// le 16/08/2026. Prochains retraits : https://console.groq.com/docs/deprecations
// API compatible OpenAI → même structure que l'appel OpenRouter.
const GROQ_LLM_MODEL = "openai/gpt-oss-120b";

type Message = { role: "system" | "user"; content: string };

async function callGroqForTask(messages: Message[]): Promise<ParsedTask> {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_LLM_MODEL,
      // Ce modèle réfléchit avant de répondre, et sa réflexion compte dans la limite.
      max_tokens: 1024,
      reasoning_effort: "low",
      messages,
      tools: [PARSE_TASK_TOOL],
      tool_choice: { type: "function", function: { name: "create_task" } },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Groq LLM error (${response.status}): ${body}`);
  }

  const data = await response.json() as {
    choices: { message: { tool_calls?: { function: { name: string; arguments: string } }[] } }[];
  };
  const toolCall = data.choices[0]?.message.tool_calls?.find((c) => c.function.name === "create_task");
  if (!toolCall) throw new Error("Groq LLM n'a renvoyé aucun appel d'outil exploitable");

  return JSON.parse(toolCall.function.arguments) as ParsedTask;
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

// Stateless : rien n'est persisté avant/après l'appel.
export async function parseTaskFromText(text: string, now: string): Promise<ParsedTask> {
  return callGroqForTask([
    { role: "system", content: TASK_PARSING_SYSTEM_PROMPT },
    { role: "user", content: `Heure actuelle : ${now}\nCalendrier : ${upcomingDays(now)}\nDemande de l'utilisateur : "${text}"` },
  ]);
}

// ─── Groq Whisper — transcription audio → texte ──────────────────────────────
// Whisper large-v3-turbo : meilleur ratio précision/vitesse, multilingue,
// ~200x temps réel sur l'infra Groq. Free tier : 28 800 s/jour (~8h d'audio).
const GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";

export async function transcribeWithGroqWhisper(audioBase64: string, format: string): Promise<string> {
  const audioBuffer = Buffer.from(audioBase64, "base64");
  const audioBlob   = new Blob([audioBuffer], { type: `audio/${format}` });

  const formData = new FormData();
  formData.append("file", audioBlob, `recording.${format}`);
  formData.append("model", GROQ_WHISPER_MODEL);
  // response_format=text → corps de la réponse = texte brut (pas de JSON à parser)
  formData.append("response_format", "text");

  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: formData,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Groq Whisper error (${response.status}): ${body}`);
  }

  const transcription = (await response.text()).trim();
  if (!transcription) throw new Error("Groq Whisper a renvoyé une transcription vide");
  return transcription;
}

// Pipeline audio : 1) transcription Whisper → 2) parsing LLM identique au chemin texte.
// Deux étapes séparées pour fiabilité (pas de modèle multimodal requis).
export async function parseTaskFromAudio(audioBase64: string, format: string, now: string): Promise<ParsedTask> {
  const transcription = await transcribeWithGroqWhisper(audioBase64, format);
  return parseTaskFromText(transcription, now);
}
