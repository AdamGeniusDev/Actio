import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, like } from "drizzle-orm";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import { sendByEmailInstead } from "@/lib/alert-dispatcher";
import { createRouter } from "@/lib/create-app";
import env from "@/lib/env";
import { sharedInviteUrl } from "@/lib/garant-links";
import { sendText } from "@/lib/whatsapp";

// Webhook de Meta : les réponses des garants et les messages non livrés.
const { garantInvites } = schema;
const UUID = /^[0-9a-f-]{36}$/i;

interface WebhookBody {
  entry?: { changes?: { value?: {
    messages?: { from?: string; type?: string; text?: { body?: string } }[];
    statuses?: { status?: string; biz_opaque_callback_data?: string }[];
  } }[] }[];
}

/** Le Bénin est passé à 10 chiffres (01…), mais WhatsApp garde souvent l'ancien numéro. */
function comparable(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^22901(?=\d{8}$)/, "229");
}

/** Le garant a envoyé le message de confirmation depuis son propre WhatsApp. */
async function acceptInvite(from: string, text: string): Promise<void> {
  const code = text.match(/\b[0-9a-f]{8}\b/i)?.[0].toLowerCase();
  if (!code) return;
  const invites = await db.query.garantInvites.findMany({ where: like(garantInvites.token, `${code}%`) });
  const invite = invites.find((i) => i.garantEmail.startsWith("+") && comparable(i.garantEmail) === comparable(from));
  if (!invite || invite.status === "accepted") return;
  if (invite.status === "pending" && invite.expiresAt < new Date()) return;

  await db
    .update(garantInvites)
    .set({ status: "accepted", respondedAt: new Date() })
    .where(and(eq(garantInvites.id, invite.id), eq(garantInvites.token, invite.token)));
  await sendText(
    `+${from}`,
    `C’est noté ! Vous serez prévenu ici si ${invite.userName} ne confirme pas un rappel important. Pour arrêter : ${sharedInviteUrl(invite.token)}`,
  ).catch((error) => console.error(`[whatsapp] Confirmation non envoyée: ${error}`));
}

function isSigned(body: string, signature: string | undefined): boolean {
  if (!env.WHATSAPP_APP_SECRET || !signature) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex")}`);
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

const whatsappRouter = createRouter();

// Meta vérifie l'adresse une fois, quand on l'enregistre.
whatsappRouter.get("/whatsapp/webhook", (c) => {
  const valid = !!env.WHATSAPP_VERIFY_TOKEN
    && c.req.query("hub.mode") === "subscribe"
    && c.req.query("hub.verify_token") === env.WHATSAPP_VERIFY_TOKEN;
  return valid ? c.text(c.req.query("hub.challenge") ?? "") : c.text("Interdit", 403);
});

whatsappRouter.post("/whatsapp/webhook", async (c) => {
  const raw = await c.req.text();
  if (!isSigned(raw, c.req.header("x-hub-signature-256"))) return c.text("Signature invalide", 401);

  const values = ((JSON.parse(raw) as WebhookBody).entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .flatMap((change) => change.value ?? []);
  // Sans attendre : Meta renvoie le même événement si la réponse tarde.
  const work = values.flatMap((value) => [
    ...(value.messages ?? []).map(async (m) => {
      if (m.from && m.text?.body) await acceptInvite(m.from, m.text.body);
    }),
    ...(value.statuses ?? []).map(async (s) => {
      const alertId = s.biz_opaque_callback_data;
      if (s.status === "failed" && alertId && UUID.test(alertId)) await sendByEmailInstead(alertId);
    }),
  ]);
  void Promise.allSettled(work).then((results) => {
    for (const r of results) if (r.status === "rejected") console.error(`[whatsapp] Événement non traité: ${r.reason}`);
  });
  return c.text("ok");
});

export default whatsappRouter;
