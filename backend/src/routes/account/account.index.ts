import { createRoute, z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import * as HttpStatusCodes from "stoker/http-status-codes";
import { jsonContent } from "stoker/openapi/helpers";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import { createRouter } from "@/lib/create-app";
import { errorJsonMessage } from "@/lib/json-message";
import { cancelPaddleSubscription } from "@/lib/paddle";
import { errorSchema } from "@/lib/zod-openapi-error-schema";
import { authMiddleware } from "@/middlewares/auth.middlewares";
import subscriptionQueries from "@/routes/subscriptions/subscriptions.queries";

const deleteAccount = createRoute({
  tags: ["Compte"],
  method: "delete",
  path: "/account",
  summary: "Supprimer définitivement mon compte",
  responses: {
    [HttpStatusCodes.OK]: jsonContent(z.object({ deleted: z.literal(true) }), "Compte supprimé"),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
    [HttpStatusCodes.INTERNAL_SERVER_ERROR]: jsonContent(errorSchema, "Erreur interne"),
  },
});

const accountRouter = createRouter();
accountRouter.use("/account", authMiddleware);
accountRouter.openapi(deleteAccount, async (c) => {
  const userId = c.var.user.id;
  const failed = (reason: unknown) => {
    c.var.logger.error(`Échec de la suppression du compte ${userId}: ${reason}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Le compte n'a pas pu être supprimé. Réessayez dans un instant.",
    });
  };

  // L'abonnement d'abord : sans compte, le client ne pourrait plus l'arrêter.
  const subscription = await subscriptionQueries.getOwnSubscription(userId);
  if (!subscription.success) return failed(subscription.error.message);
  try {
    if (subscription.data?.provider === "paddle" && subscription.data.providerSubscriptionId) {
      await cancelPaddleSubscription(subscription.data.providerSubscriptionId);
    }
    // Sessions, alertes, invitations et abonnement partent avec (ON DELETE CASCADE).
    await db.delete(schema.user).where(eq(schema.user.id, userId));
  } catch (error) {
    return failed(error);
  }
  return c.json({ deleted: true as const }, HttpStatusCodes.OK);
});

export default accountRouter;
