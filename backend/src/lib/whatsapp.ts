import env from "@/lib/env";

// WhatsApp Cloud API (Meta). Hors d'une conversation ouverte par le garant,
// seul un modèle validé par Meta peut être envoyé, jamais un texte libre.
const API_URL = "https://graph.facebook.com/v27.0";
const TIMEOUT_MS = 15_000;
export const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Modèle « alerte_garant », dans cet ordre :
 * Bonjour {{1}}, {{2}} n'a pas confirmé sa tâche « {{3}} » dans Actio. […]
 */
export interface GarantAlert {
  garantName: string;
  userName: string;
  taskTitle: string;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s().-]/g, "").replace(/^00/, "+");
}

/** Sans webhook, un garant ne peut pas prouver son numéro : aucune invitation n'est alors possible. */
export function canInviteOnWhatsapp(): boolean {
  return !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_PUBLIC_NUMBER
    && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN);
}

/** Meta refuse les retours à la ligne, tabulations et longues suites d'espaces. */
function param(value: string) {
  return { type: "text", text: value.replace(/\s+/g, " ").trim().slice(0, 200) || "-" };
}

/** `alertId` revient dans le webhook si le message n'est finalement pas livré. */
export function sendGarantAlert(phone: string, alert: GarantAlert, alertId?: string): Promise<string> {
  return sendTemplate(phone, env.WHATSAPP_TEMPLATE, env.WHATSAPP_TEMPLATE_LANGUAGE, [
    alert.garantName, alert.userName, alert.taskTitle,
  ], alertId);
}

export function sendTemplate(phone: string, name: string, language: string, values: string[] = [], callbackData?: string): Promise<string> {
  return send(phone, {
    type: "template",
    template: {
      name,
      language: { code: language },
      ...(values.length > 0 && { components: [{ type: "body", parameters: values.map(param) }] }),
    },
    ...(callbackData && { biz_opaque_callback_data: callbackData }),
  });
}

/** Texte libre : seulement dans les 24 heures qui suivent un message de cette personne. */
export function sendText(phone: string, body: string): Promise<string> {
  return send(phone, { type: "text", text: { body } });
}

/** Renvoie l'identifiant du message accepté par Meta (accepté ne veut pas dire reçu). */
async function send(phone: string, content: Record<string, unknown>): Promise<string> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    throw new Error("WhatsApp non configuré (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID manquant)");
  }
  const to = normalizePhone(phone);
  if (!E164.test(to)) throw new Error("WhatsApp: numéro invalide, l'indicatif du pays est obligatoire (+33…)");

  const response = await fetch(`${API_URL}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      ...content,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body = await response.json().catch(() => null) as
    { messages?: { id: string }[]; error?: { code?: number; message?: string } } | null;
  const id = body?.messages?.[0]?.id;
  if (!response.ok || !id) {
    throw new Error(`WhatsApp a refusé l'envoi (${response.status}, code ${body?.error?.code ?? "?"}): ${body?.error?.message ?? "réponse illisible"}`);
  }
  return id;
}
