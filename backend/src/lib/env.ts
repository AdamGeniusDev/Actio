import { z } from "zod";

// Fail fast au démarrage plutôt qu'au premier appel en prod.
const envSchema = z.object({
  DATABASE_URL: z.url(),
  PORT: z.string().default("8000").transform(Number),
  LOG_LEVEL: z.enum(["info", "warn", "error", "debug", "trace", "fatal"]).default("info"),
  PUBLIC_BASE_URL: z.url(),
  ALLOWED_ORIGIN: z.string().optional(),

  BETTER_AUTH_SECRET: z.string().min(16, "BETTER_AUTH_SECRET doit faire au moins 16 caractères — génère une vraie valeur avec `openssl rand -base64 32`"),

  // Liste séparée par des virgules : Google émet un client ID par plateforme.
  GOOGLE_CLIENT_ID: z.string().min(1).transform((value) => value.split(",").map((id) => id.trim())),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_PLACES_API_KEY: z.string().min(1),
  // Recherche de lieux quand Google refuse. Clé gratuite sur geoapify.com.
  GEOAPIFY_API_KEY: z.string().optional(),

  // OpenRouter — plus utilisé activement (remplacé par Groq), conservé pour compatibilité.
  // Groq — transcription Whisper (audio → texte) + parsing LLM (Llama 3.3 70B).
  // Créer une clé gratuite sur console.groq.com.
  GROQ_API_KEY: z.string().min(1),

  MONEROO_API_KEY: z.string().min(1),
  MONEROO_WEBHOOK_SECRET: z.string().min(1),

  // Paddle (Europe et reste du monde). Clé « pdl_sdbx_ » : compte de test.
  PADDLE_API_KEY: z.string().optional(),
  PADDLE_CLIENT_TOKEN: z.string().optional(), // public, utilisé par la page de paiement
  PADDLE_PRICE_ID_MONTHLY: z.string().optional(),
  PADDLE_PRICE_ID_YEARLY: z.string().optional(),
  PADDLE_WEBHOOK_SECRET: z.string().optional(),

  // Affichés sur les pages légales. À remplir avant le lancement.
  LEGAL_NAME: z.string().optional(),
  LEGAL_ADDRESS: z.string().optional(),
  SUPPORT_EMAIL: z.email().default("supportactio@gmail.com"),

  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  // Brevo : écrit à tout le monde sans domaine, avec un expéditeur vérifié. Prioritaire sur Resend.
  BREVO_API_KEY: z.string().optional(),
  BREVO_SENDER_EMAIL: z.email().optional(),

  // WhatsApp Cloud API (Meta) — optionnel, le canal échoue explicitement tant
  // que non configuré (cf. lib/whatsapp.ts).
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_PUBLIC_NUMBER: z.string().optional(), // numéro d'Actio (+33…), auquel le garant répond
  WHATSAPP_APP_SECRET: z.string().optional(),    // clé secrète de l'app Meta, signe les webhooks
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),  // texte choisi par nous, recopié dans le webhook chez Meta
  WHATSAPP_TEMPLATE: z.string().default("alerte_garant"),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default("fr"),

  // Termii (SMS) — en pause, plus proposé dans l'app (cf. lib/termii.ts).
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().optional(),
  TERMII_BASE_URL: z.url().optional(), // vérifie ta valeur exacte dans le dashboard Termii
});

export type Env = z.infer<typeof envSchema>;

let env: Env;
try {
  env = envSchema.parse(process.env);
} catch (error) {
  console.error("❌ Variables d'environnement invalides ou manquantes :");
  console.error(error);
  process.exit(1);
}

export default env;
