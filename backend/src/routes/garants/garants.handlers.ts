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
import { answeredPage, choicePage, inviteEmail, invalidPage } from "./garants.pages";
import type { GetGarantStatus, InviteGarant } from "./garants.routes";

const { garantInvites } = schema;
const INVITE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

export const inviteGarantHandler: AppRouteHandler<InviteGarant> = async (c) => {
  const { garantEmail, garantName } = c.req.valid("json");
  const user = c.var.user;
  const email = garantEmail.toLowerCase();
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + INVITE_VALIDITY_MS);

  try {
    // Une seule invitation par garant : la renvoyer remplace l'ancien lien.
    await db
      .insert(garantInvites)
      .values({ userId: user.id, userName: user.name, garantEmail: email, garantName, token, expiresAt })
      .onConflictDoUpdate({
        target: [garantInvites.userId, garantInvites.garantEmail],
        set: { token, expiresAt, userName: user.name, garantName, status: "pending", respondedAt: null },
      });

    const url = `${env.PUBLIC_BASE_URL}/api/garants/consent?token=${token}`;
    const { subject, text, html } = inviteEmail(requestLanguage(c.req.raw.headers), user.name, garantName, url);
    await sendEmail(email, subject, text, html);
  } catch (error) {
    c.var.logger.error(`Échec de l'invitation du garant: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Impossible d'envoyer l'e-mail d'invitation pour le moment.",
    });
  }
  return c.json({ status: "invited" as const }, HttpStatusCodes.OK);
};

export const getGarantStatusHandler: AppRouteHandler<GetGarantStatus> = async (c) => {
  const { email } = c.req.valid("query");
  const invite = await db.query.garantInvites.findFirst({
    where: and(eq(garantInvites.userId, c.var.user.id), eq(garantInvites.garantEmail, email.toLowerCase())),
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

export async function showConsentHandler(c: PublicContext) {
  const lang = pageLanguage(c);
  const invite = await findInvite(c.req.query("token"));
  if (!invite) return c.html(invalidPage(lang, "unknown"), 400);
  if (isExpired(invite)) return c.html(invalidPage(lang, "expired"), 400);
  return c.html(choicePage(lang, invite.userName, invite.token));
}

export function answerConsentHandler(status: "accepted" | "declined") {
  return async (c: PublicContext) => {
    const lang = pageLanguage(c);
    const invite = await findInvite(c.req.query("token"));
    if (!invite) return c.html(invalidPage(lang, "unknown"), 400);
    if (isExpired(invite)) return c.html(invalidPage(lang, "expired"), 400);

    await db.update(garantInvites).set({ status, respondedAt: new Date() }).where(eq(garantInvites.id, invite.id));
    return c.html(answeredPage(lang, status === "accepted", invite.userName));
  };
}
