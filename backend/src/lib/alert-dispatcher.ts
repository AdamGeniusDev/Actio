import { and, asc, eq, lte } from "drizzle-orm";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import { sendNotificationViaChannel } from "@/lib/notification-senders";
import { normalizePhone } from "@/lib/whatsapp";

// Envoie les alertes des garants à l'heure prévue, dans le même processus que
// l'API. Un minuteur vise la prochaine alerte au lieu d'interroger la base en
// boucle : elle peut ainsi se mettre en veille entre deux alertes.
const { pendingNotifications, garantInvites } = schema;
type Alert = typeof pendingNotifications.$inferSelect;
type Invite = typeof garantInvites.$inferSelect;

const MAX_WAIT_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_ERROR_MS = 60_000;
/** Serveur arrêté trop longtemps : prévenir la veille au soir n'aide plus personne. */
const MAX_LATE_MS = 12 * 60 * 60 * 1000;
/** Au réveil du serveur, laisse passer une éventuelle annulation avant d'envoyer. */
const STARTUP_DELAY_MS = 20_000;
const SEND_RETRY_DELAYS_MS = [5_000, 20_000];

let timer: ReturnType<typeof setTimeout> | undefined;
let wakeAt = Infinity;

/** À appeler quand une alerte est créée ou déplacée. */
export function wakeDispatcherAt(date: Date): void {
  if (date.getTime() >= wakeAt) return;
  clearTimeout(timer);
  wakeAt = date.getTime();
  timer = setTimeout(() => void run(), Math.min(Math.max(wakeAt - Date.now(), 0), MAX_WAIT_MS));
}

export function startDispatcher(): void {
  wakeDispatcherAt(new Date(Date.now() + STARTUP_DELAY_MS));
}

async function run(): Promise<void> {
  wakeAt = Infinity;
  try {
    await dispatchDueAlerts();
    const [next] = await db
      .select({ at: pendingNotifications.scheduledAt })
      .from(pendingNotifications)
      .where(eq(pendingNotifications.status, "pending"))
      .orderBy(asc(pendingNotifications.scheduledAt))
      .limit(1);
    wakeDispatcherAt(next?.at ?? new Date(Date.now() + MAX_WAIT_MS));
  } catch (error) {
    console.error(`[alertes] Erreur, nouvel essai dans une minute: ${error}`);
    wakeDispatcherAt(new Date(Date.now() + RETRY_AFTER_ERROR_MS));
  }
}

export async function dispatchDueAlerts(): Promise<void> {
  // Réservées et lues en une seule requête : deux instances du serveur ne
  // peuvent pas envoyer la même alerte.
  const due = await db
    .update(pendingNotifications)
    .set({ status: "sent", sentAt: new Date() })
    .where(and(eq(pendingNotifications.status, "pending"), lte(pendingNotifications.scheduledAt, new Date())))
    .returning();
  await Promise.all(due.map(deliver));
}

async function deliver(alert: Alert): Promise<void> {
  try {
    if (Date.now() - alert.scheduledAt.getTime() > MAX_LATE_MS) throw new Error("trop tard pour l'envoyer");
    const invite = await findInvite(alert);
    if (!hasConsent(alert, invite)) {
      await setStatus(alert.id, "cancelled");
      console.log(`[alertes] ${alert.id} non envoyée: le garant n'a pas accepté l'invitation.`);
      return;
    }
    await sendWithRetry(alert, invite);
    console.log(`[alertes] ${alert.id} envoyée (${alert.channel}).`);
  } catch (error) {
    console.error(`[alertes] Échec de ${alert.id}: ${error}`);
    if (await sendByEmailInstead(alert.id).catch(() => false)) return;
    await setStatus(alert.id, "failed").catch((e) => console.error(`[alertes] Statut non enregistré: ${e}`));
  }
}

/**
 * WhatsApp a échoué, tout de suite ou plus tard (webhook) : la même alerte part
 * par e-mail. Une seule fois, car elle change alors de canal. Renvoie false si
 * rien n'a été tenté.
 */
export async function sendByEmailInstead(id: string): Promise<boolean> {
  const alert = await db.query.pendingNotifications.findFirst({ where: eq(pendingNotifications.id, id) });
  // « sent » = prise en charge. Annulée entre-temps, la tâche est faite : on n'inquiète personne.
  if (!alert?.fallbackEmail || alert.channel !== "whatsapp" || alert.status !== "sent") return false;
  if (Date.now() - alert.scheduledAt.getTime() > MAX_LATE_MS) return false;

  const invite = await findInvite(alert);
  const [email] = await db
    .update(pendingNotifications)
    .set({
      channel: "email",
      garantContact: alert.fallbackEmail,
      fallbackEmail: null,
      message: `${invite?.userName ?? "Votre proche"} n'a pas encore confirmé : "${alert.message}". Merci de vérifier que tout va bien.`,
    })
    .where(and(eq(pendingNotifications.id, id), eq(pendingNotifications.channel, "whatsapp"), eq(pendingNotifications.status, "sent")))
    .returning();
  if (!email) return false;
  console.log(`[alertes] ${id} : WhatsApp a échoué, envoi par e-mail.`);
  await deliver(email);
  return true;
}

/** L'invitation est rangée par contact : e-mail, ou numéro international pour WhatsApp. */
async function findInvite(alert: Alert): Promise<Invite | undefined> {
  if (alert.channel !== "email" && alert.channel !== "whatsapp") return undefined;
  const contact = alert.channel === "whatsapp"
    ? normalizePhone(alert.garantContact)
    : alert.garantContact.trim().toLowerCase();
  return db.query.garantInvites.findFirst({
    where: and(eq(garantInvites.userId, alert.userId), eq(garantInvites.garantEmail, contact)),
  });
}

/** Un garant invité n'est prévenu que s'il a accepté. Sur WhatsApp, Meta exige toujours cet accord. */
function hasConsent(alert: Alert, invite: Invite | undefined): boolean {
  if (alert.channel === "whatsapp") return invite?.status === "accepted";
  return !invite || invite.status === "accepted";
}

async function sendWithRetry(alert: Alert, invite: Invite | undefined): Promise<void> {
  for (const delay of [...SEND_RETRY_DELAYS_MS, null]) {
    try {
      return await sendNotificationViaChannel(alert.channel, alert.garantContact, alert.message, invite, alert.id);
    } catch (error) {
      if (delay === null) throw error;
      await Bun.sleep(delay);
    }
  }
}

async function setStatus(id: string, status: "failed" | "cancelled"): Promise<void> {
  await db.update(pendingNotifications).set({ status, sentAt: null }).where(eq(pendingNotifications.id, id));
}
