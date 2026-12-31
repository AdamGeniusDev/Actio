import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import * as HttpStatusCodes from "stoker/http-status-codes";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import env from "@/lib/env";
import { pageLanguage, requestLanguage } from "@/lib/html";
import { errorJsonMessage } from "@/lib/json-message";
import sendEmail from "@/lib/send-email";
import type { AppBindings, AppRouteHandler } from "@/lib/types";
import { canInviteOnWhatsapp, normalizePhone } from "@/lib/whatsapp";
import { answeredPage, choicePage, whatsappChoicePage, inviteEmail, invalidPage } from "./garants.pages";
import type { CreateInviteLink, GetGarantStatus, InviteGarant } from "./garants.routes";

const { garantInvites } = schema;
const INVITE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Enregistre l'invitation et renvoie son lien. Une seule par garant : la
 * renvoyer remplace l'ancien lien. `contact` est un e-mail en minuscules, ou un
 * numéro international pour WhatsApp (la colonne garde son ancien nom).
 */
async function saveInvite(user: { id: string; name: string }, contact: string, garantName: string): Promise<string> {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + INVITE_VALIDITY_MS);
  await db
    .insert(garantInvites)
    .values({ userId: user.id, userName: user.name, garantEmail: contact, garantName, token, expiresAt })
    .onConflictDoUpdate({
      target: [garantInvites.userId, garantInvites.garantEmail],
      set: { token, expiresAt, userName: user.name, garantName, status: "pending", respondedAt: null },
    });
  return `${env.PUBLIC_BASE_URL}/api/garants/consent?token=${token}`;
}

export const createInviteLinkHandler: AppRouteHandler<CreateInviteLink> = async (c) => {
  const { garantPhone, garantName } = c.req.valid("json");
  if (!canInviteOnWhatsapp()) {
    return errorJsonMessage(c, {
      status: HttpStatusCodes.SERVICE_UNAVAILABLE,
      message: "Les alertes WhatsApp ne sont pas encore disponibles.",
    });
  }
  try {
    return c.json({ url: await saveInvite(c.var.user, garantPhone, garantName) }, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec du lien d'invitation: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Impossible de préparer l'invitation pour le moment.",
    });
  }
};

export const inviteGarantHandler: AppRouteHandler<InviteGarant> = async (c) => {
  const { garantEmail, garantName, linkFallback } = c.req.valid("json");
  const user = c.var.user;
  const email = garantEmail.toLowerCase();

  let url: string | undefined;
  try {
    url = await saveInvite(user, email, garantName);
    const { subject, text, html } = inviteEmail(requestLanguage(c.req.raw.headers), user.name, garantName, url);
    await sendEmail(email, subject, text, html);
  } catch (error) {
    c.var.logger.error(`Échec de l'invitation du garant: ${error}`);
    // Le lien n'est rendu que si l'e-mail n'est pas parti : reçu par le garant, il prouve son accord.
    if (linkFallback && url) return c.json({ status: "invited" as const, url }, HttpStatusCodes.OK);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Impossible d'envoyer l'e-mail d'invitation pour le moment.",
    });
  }
  return c.json({ status: "invited" as const }, HttpStatusCodes.OK);
};

export const getGarantStatusHandler: AppRouteHandler<GetGarantStatus> = async (c) => {
  const { email, phone } = c.req.valid("query");
  const contact = phone ?? email!.toLowerCase();
  const invite = await db.query.garantInvites.findFirst({
    where: and(eq(garantInvites.userId, c.var.user.id), eq(garantInvites.garantEmail, contact)),
  });
  return c.json({ status: invite?.status ?? ("not_invited" as const) }, HttpStatusCodes.OK);
};

type PublicContext = Context<AppBindings>;

function findInvite(token: string | undefined) {
  return token ? db.query.garantInvites.findFirst({ where: eq(garantInvites.token, token) }) : undefined;
}

/** Un garant qui a déjà répondu garde un lien valable, pour pouvoir changer d'avis. */
function isExpired(invite: typeof garantInvites.$inferSelect): boolean {
  return invite.status === "pending" && invite.expiresAt < new Date();
}

/** Pour WhatsApp, l'accord vient du téléphone du garant (routes/whatsapp), jamais de ce lien : l'utilisateur l'a aussi. */
function isPhone(invite: typeof garantInvites.$inferSelect): boolean {
  return invite.garantEmail.startsWith("+");
}

export async function showConsentHandler(c: PublicContext) {
  const lang = pageLanguage(c);
  const invite = await findInvite(c.req.query("token"));
  if (!invite) return c.html(invalidPage(lang, "unknown"), 400);
  if (isExpired(invite)) return c.html(invalidPage(lang, "expired"), 400);
  return c.html(isPhone(invite) && env.WHATSAPP_PUBLIC_NUMBER
    ? whatsappChoicePage(lang, invite.userName, invite.token, env.WHATSAPP_PUBLIC_NUMBER)
    : choicePage(lang, invite.userName, invite.token));
}

export function answerConsentHandler(status: "accepted" | "declined") {
  return async (c: PublicContext) => {
    const lang = pageLanguage(c);
    const invite = await findInvite(c.req.query("token"));
    if (!invite) return c.html(invalidPage(lang, "unknown"), 400);
    if (isExpired(invite)) return c.html(invalidPage(lang, "expired"), 400);

    if (status === "accepted" && isPhone(invite)) return showConsentHandler(c);

    await db.update(garantInvites).set({ status, respondedAt: new Date() }).where(eq(garantInvites.id, invite.id));
    return c.html(answeredPage(lang, status === "accepted", invite.userName));
  };
}

/** Fiche contact : enregistrée, WhatsApp affiche « Actio » au lieu du numéro. */
export function contactCardHandler(c: PublicContext) {
  if (!env.WHATSAPP_PUBLIC_NUMBER) return c.notFound();
  const card = [
    "BEGIN:VCARD", "VERSION:3.0", "N:;Actio;;;", "FN:Actio",
    `TEL;TYPE=CELL:${normalizePhone(env.WHATSAPP_PUBLIC_NUMBER)}`, `URL:${env.PUBLIC_BASE_URL}`, "END:VCARD", "",
  ].join("\r\n");
  return c.body(card, 200, {
    "content-type": "text/vcard; charset=utf-8",
    "content-disposition": 'attachment; filename="actio.vcf"',
  });
}
