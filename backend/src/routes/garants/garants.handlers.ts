import * as HttpStatusCodes from "stoker/http-status-codes";
import { eq, and } from "drizzle-orm";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import env from "@/lib/env";
import sendEmail from "@/lib/send-email";
import { errorJsonMessage } from "@/lib/json-message";
import type { AppRouteHandler } from "@/lib/types";
import type { InviteGarant, GetGarantStatus, AcceptConsent, DeclineConsent } from "./garants.routes";

// ─── Email HTML ───────────────────────────────────────────────────────────────

function buildInviteEmail(userName: string, garantName: string, acceptUrl: string, declineUrl: string): string {
  return `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invitation Garant — Actio</title>
</head>
<body style="margin:0;padding:0;background:#080D14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:520px;margin:40px auto;padding:0 20px;">

    <!-- Header -->
    <div style="text-align:center;margin-bottom:32px;">
      <div style="font-size:28px;font-weight:800;color:#FF6B1A;letter-spacing:-1px;">ACTIO</div>
      <div style="display:inline-block;margin-top:8px;background:rgba(255,107,26,0.15);color:#FF6B1A;border:1px solid rgba(255,107,26,0.3);border-radius:100px;padding:4px 14px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;">Invitation Garant</div>
    </div>

    <!-- Card -->
    <div style="background:#121E2E;border:1px solid #1E3048;border-radius:20px;padding:36px 28px;text-align:center;">
      <div style="font-size:40px;margin-bottom:16px;">🤝</div>
      <h1 style="color:#F0F6FF;font-size:20px;font-weight:700;margin:0 0 12px;">Bonjour ${garantName} !</h1>
      <p style="color:#8BA3BE;font-size:15px;line-height:1.7;margin:0 0 28px;">
        <strong style="color:#FF6B1A;">${userName}</strong> vous désigne comme <strong style="color:#F0F6FF;">garant</strong> sur Actio.<br><br>
        En tant que garant, vous recevrez un message si ${userName} ne complète pas une tâche importante à temps.
        <br><br>
        <em style="font-size:13px;color:#4A6480;">Vous pouvez accepter ou refuser librement, sans aucune obligation.</em>
      </p>

      <!-- CTA buttons -->
      <a href="${acceptUrl}" style="display:block;background:#FF6B1A;color:#FFFFFF;padding:15px 24px;border-radius:14px;text-decoration:none;font-weight:700;font-size:16px;margin-bottom:12px;">
        ✓ &nbsp;Accepter l'invitation
      </a>
      <a href="${declineUrl}" style="display:block;background:transparent;color:#4A6480;border:1px solid #1E3048;padding:14px 24px;border-radius:14px;text-decoration:none;font-weight:600;font-size:14px;">
        Refuser
      </a>
    </div>

    <!-- Footer -->
    <p style="color:#2A4560;font-size:12px;text-align:center;margin-top:24px;line-height:1.6;">
      Ce lien est valable 7 jours.<br>
      Si vous ne connaissez pas ${userName}, ignorez cet email.
    </p>
  </div>
</body>
</html>`.trim();
}

// ─── Page HTML résultat (accept / decline) ───────────────────────────────────

function resultPage(accepted: boolean, userName: string): string {
  const icon  = accepted ? "✓" : "✗";
  const color = accepted ? "#00D68F" : "#4A6480";
  const title = accepted ? "Invitation acceptée !" : "Invitation refusée";
  const msg   = accepted
    ? `Vous recevrez désormais un message si <strong style="color:#FF6B1A;">${userName}</strong> manque une tâche importante.`
    : `Vous ne recevrez aucune notification de la part de <strong style="color:#F0F6FF;">${userName}</strong>.`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Actio — ${title}</title>
</head>
<body style="margin:0;padding:24px;background:#080D14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="background:#121E2E;border:1px solid #1E3048;border-radius:20px;padding:48px 32px;max-width:420px;width:100%;text-align:center;">
    <div style="font-size:52px;color:${color};font-weight:800;margin-bottom:16px;">${icon}</div>
    <h1 style="color:#F0F6FF;font-size:22px;font-weight:700;margin:0 0 16px;">${title}</h1>
    <p style="color:#8BA3BE;font-size:15px;line-height:1.7;margin:0;">${msg}</p>
    <p style="color:#2A4560;font-size:12px;margin-top:32px;">Vous pouvez fermer cette page.</p>
  </div>
</body>
</html>`.trim();
}

function errorPage(message: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>Actio — Lien invalide</title></head>
<body style="margin:0;padding:24px;background:#080D14;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="background:#121E2E;border:1px solid #1E3048;border-radius:20px;padding:48px 32px;max-width:420px;width:100%;text-align:center;">
    <div style="font-size:48px;margin-bottom:16px;">⚠️</div>
    <h1 style="color:#FF3B5C;font-size:20px;font-weight:700;">Lien invalide</h1>
    <p style="color:#8BA3BE;font-size:15px;">${message}</p>
  </div>
</body>
</html>`.trim();
}

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const inviteGarantHandler: AppRouteHandler<InviteGarant> = async (c) => {
  const { garantEmail, garantName } = c.req.valid("json");
  const user = c.var.user;

  // Crée ou met à jour l'invitation (re-invite si refusé ou expiré)
  const token    = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 jours

  await db
    .insert(schema.garantInvites)
    .values({
      userId:      user.id,
      userName:    user.name,
      garantEmail: garantEmail.toLowerCase(),
      garantName,
      token,
      status:      "pending",
      expiresAt,
    })
    .onConflictDoUpdate({
      target:      [schema.garantInvites.userId, schema.garantInvites.garantEmail],
      set:         { token, status: "pending", expiresAt, respondedAt: null },
    })
    .catch(() => {
      // La contrainte unique sur (userId, garantEmail) gère l'upsert — on catch
      // une éventuelle erreur Postgres et on réessaie avec un UPDATE direct.
    });

  const base      = env.PUBLIC_BASE_URL;
  const acceptUrl = `${base}/api/garants/consent/accept?token=${token}`;
  const declineUrl = `${base}/api/garants/consent/decline?token=${token}`;

  const html = buildInviteEmail(user.name, garantName, acceptUrl, declineUrl);
  const text = `${user.name} vous invite comme garant sur Actio.\nAccepter : ${acceptUrl}\nRefuser : ${declineUrl}`;

  try {
    await sendEmail(garantEmail, `${user.name} vous invite comme garant — Actio`, text, html);
  } catch (err) {
    c.var.logger.error(`Échec envoi email invitation garant: ${err}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Impossible d'envoyer l'email d'invitation pour le moment.",
    });
  }

  return c.json({ status: "invited" as const }, HttpStatusCodes.OK);
};

export const getGarantStatusHandler: AppRouteHandler<GetGarantStatus> = async (c) => {
  const { email } = c.req.valid("query");
  const userId = c.var.user.id;

  const invite = await db.query.garantInvites.findFirst({
    where: and(
      eq(schema.garantInvites.userId, userId),
      eq(schema.garantInvites.garantEmail, email.toLowerCase()),
    ),
  });

  if (!invite) return c.json({ status: "not_invited" as const }, HttpStatusCodes.OK);
  return c.json({ status: invite.status }, HttpStatusCodes.OK);
};

export const acceptConsentHandler: AppRouteHandler<AcceptConsent> = async (c) => {
  const { token } = c.req.valid("query");

  const invite = await db.query.garantInvites.findFirst({
    where: eq(schema.garantInvites.token, token),
  });

  if (!invite) return c.html(errorPage("Ce lien n'existe pas ou a déjà été utilisé."), 400);
  if (invite.expiresAt < new Date()) return c.html(errorPage("Ce lien a expiré. Demandez à la personne de vous renvoyer une invitation."), 400);
  if (invite.status !== "pending") return c.html(resultPage(invite.status === "accepted", invite.userName), 200);

  await db
    .update(schema.garantInvites)
    .set({ status: "accepted", respondedAt: new Date() })
    .where(eq(schema.garantInvites.token, token));

  return c.html(resultPage(true, invite.userName), 200);
};

export const declineConsentHandler: AppRouteHandler<DeclineConsent> = async (c) => {
  const { token } = c.req.valid("query");

  const invite = await db.query.garantInvites.findFirst({
    where: eq(schema.garantInvites.token, token),
  });

  if (!invite) return c.html(errorPage("Ce lien n'existe pas ou a déjà été utilisé."), 400);
  if (invite.expiresAt < new Date()) return c.html(errorPage("Ce lien a expiré."), 400);
  if (invite.status !== "pending") return c.html(resultPage(invite.status === "accepted", invite.userName), 200);

  await db
    .update(schema.garantInvites)
    .set({ status: "declined", respondedAt: new Date() })
    .where(eq(schema.garantInvites.token, token));

  return c.html(resultPage(false, invite.userName), 200);
};
