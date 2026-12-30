import { and, count, eq, gte, inArray, lt, ne } from "drizzle-orm";
import * as HttpStatusPhrases from "stoker/http-status-phrases";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import type { QueryResult } from "@/lib/types";
import { normalizePhone } from "@/lib/whatsapp";

const { garantInvites, pendingNotifications, subscriptions } = schema;

/** Chaque message WhatsApp est payant. Au-delà, l'app passe par e-mail. */
export const WHATSAPP_MONTHLY_LIMIT = 30;

export type Notification = typeof pendingNotifications.$inferSelect;
type NewNotification = typeof pendingNotifications.$inferInsert;

async function createNotification(
  values: Omit<NewNotification, "id" | "status" | "sentAt" | "createdAt">,
): Promise<QueryResult<Notification>> {
  try {
    const [created] = await db.insert(pendingNotifications).values(values).returning();
    return { success: true, data: created };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de la création: ${error}` },
    };
  }
}

// Toujours filtré par userId — un utilisateur ne peut jamais toucher l'alerte d'un autre.
async function getOwnedNotification(id: string, userId: string): Promise<QueryResult<Notification>> {
  try {
    const [found] = await db
      .select()
      .from(pendingNotifications)
      .where(and(eq(pendingNotifications.id, id), eq(pendingNotifications.userId, userId)));

    if (!found) {
      return { success: false, error: { code: HttpStatusPhrases.NOT_FOUND, message: "Alerte non trouvée" } };
    }
    return { success: true, data: found };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de la lecture: ${error}` },
    };
  }
}

async function updateNotification(
  id: string,
  userId: string,
  patch: Partial<Pick<NewNotification, "scheduledAt" | "message" | "garantContact" | "fallbackEmail" | "channel" | "status" | "sentAt">>,
): Promise<QueryResult<Notification>> {
  const existing = await getOwnedNotification(id, userId);
  if (!existing.success) return existing;

  try {
    const [updated] = await db
      .update(pendingNotifications)
      .set(patch)
      .where(and(eq(pendingNotifications.id, id), eq(pendingNotifications.userId, userId)))
      .returning();
    return { success: true, data: updated };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de la mise à jour: ${error}` },
    };
  }
}

async function cancelNotification(id: string, userId: string): Promise<QueryResult<Notification>> {
  const existing = await getOwnedNotification(id, userId);
  if (!existing.success) return existing;

  try {
    const [cancelled] = await db
      .update(pendingNotifications)
      .set({ status: "cancelled" })
      .where(and(eq(pendingNotifications.id, id), eq(pendingNotifications.userId, userId)))
      .returning();
    return { success: true, data: cancelled };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de l'annulation: ${error}` },
    };
  }
}

async function listOwnPendingNotifications(userId: string): Promise<QueryResult<Notification[]>> {
  try {
    const rows = await db
      .select()
      .from(pendingNotifications)
      .where(and(eq(pendingNotifications.userId, userId), eq(pendingNotifications.status, "pending")));
    return { success: true, data: rows };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de la lecture: ${error}` },
    };
  }
}

/** Pourquoi cette alerte ne peut pas partir par WhatsApp, ou null si elle le peut. */
async function getWhatsappBlock(
  userId: string,
  contact: string,
  scheduledAt: Date,
  ignoredId?: string,
): Promise<QueryResult<"not_pro" | "no_consent" | "limit" | null>> {
  try {
    const monthStart = new Date(Date.UTC(scheduledAt.getUTCFullYear(), scheduledAt.getUTCMonth(), 1));
    const monthEnd = new Date(Date.UTC(scheduledAt.getUTCFullYear(), scheduledAt.getUTCMonth() + 1, 1));
    const [[subscription], [invite], [used]] = await Promise.all([
      db.select({ isPro: subscriptions.isPro }).from(subscriptions).where(eq(subscriptions.userId, userId)),
      db.select({ status: garantInvites.status }).from(garantInvites)
        .where(and(eq(garantInvites.userId, userId), eq(garantInvites.garantEmail, normalizePhone(contact)))),
      db.select({ total: count() }).from(pendingNotifications).where(and(
        eq(pendingNotifications.userId, userId),
        eq(pendingNotifications.channel, "whatsapp"),
        inArray(pendingNotifications.status, ["pending", "sent"]),
        gte(pendingNotifications.scheduledAt, monthStart),
        lt(pendingNotifications.scheduledAt, monthEnd),
        ignoredId ? ne(pendingNotifications.id, ignoredId) : undefined,
      )),
    ]);
    const block = !subscription?.isPro ? "not_pro"
      : invite?.status !== "accepted" ? "no_consent"
      : used.total >= WHATSAPP_MONTHLY_LIMIT ? "limit"
      : null;
    return { success: true, data: block };
  } catch (error) {
    return {
      success: false,
      error: { code: HttpStatusPhrases.INTERNAL_SERVER_ERROR, message: `Échec de la vérification WhatsApp: ${error}` },
    };
  }
}

const queries = {
  getWhatsappBlock,
  createNotification,
  getOwnedNotification,
  updateNotification,
  cancelNotification,
  listOwnPendingNotifications,
};

export default queries;
