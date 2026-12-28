import * as HttpStatusCodes from "stoker/http-status-codes";

import { errorJsonMessage } from "@/lib/json-message";
import { initiateProCheckout, verifyMonerooSignature } from "@/lib/moneroo";
import { createPaddleCheckout, createPaddlePortalUrl, getPaddleSubscription, verifyPaddleSignature, type PaddleSubscription } from "@/lib/paddle";
import { resolvePaymentProvider } from "@/lib/region";
import type { AppRouteHandler } from "@/lib/types";
import env from "@/lib/env";
import queries from "./subscriptions.queries";
import type { CreateCheckout, CreatePortal, GetStatus, MonerooWebhook, PaddleWebhook } from "./subscriptions.routes";

// Montants XOF (FCFA) — synchronisés avec les prix affichés dans le pricing screen.
const MONEROO_AMOUNTS: Record<"monthly" | "yearly", number> = {
  monthly: 1_000,
  yearly:  9_900,
};

export const createCheckoutHandler: AppRouteHandler<CreateCheckout> = async (c) => {
  const { returnUrl, countryCode, billingPeriod } = c.req.valid("json");
  const user = c.var.user;
  const provider = resolvePaymentProvider(countryCode);

  // Évite de faire payer deux fois.
  const current = await queries.getOwnSubscription(user.id);
  if (current.success && current.data?.isPro) {
    return errorJsonMessage(c, { status: HttpStatusCodes.CONFLICT, message: "Vous avez déjà l'offre Pro." });
  }

  try {
    if (provider === "paddle") {
      const checkoutUrl = await createPaddleCheckout({
        userId: user.id,
        email: user.email,
        returnUrl,
        billingPeriod,
      });
      return c.json({ checkoutUrl }, HttpStatusCodes.OK);
    }

    // better-auth ne stocke qu'un "name" unique ; Moneroo exige first/last séparés.
    const [firstName, ...rest] = user.name.trim().split(/\s+/);
    const lastName = rest.join(" ") || firstName;

    // Moneroo exige une URL de retour HTTPS — le deep link natif (actio://) est rejeté.
    // On passe par notre propre endpoint /api/subscriptions/callback qui redirige vers le
    // deep link après paiement.
    const monerooReturnUrl = `${env.PUBLIC_BASE_URL}/api/subscriptions/callback?returnUrl=${encodeURIComponent(returnUrl)}`;

    const { checkoutUrl } = await initiateProCheckout({
      userId:   user.id,
      email:    user.email,
      firstName,
      lastName,
      amount:   MONEROO_AMOUNTS[billingPeriod],
      currency: "XOF",
      returnUrl: monerooReturnUrl,
    });
    return c.json({ checkoutUrl }, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec de la création du paiement (${provider}): ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "Impossible de créer le paiement pour le moment, réessayez plus tard.",
    });
  }
};

export const createPortalHandler: AppRouteHandler<CreatePortal> = async (c) => {
  const result = await queries.getOwnSubscription(c.var.user.id);
  try {
    if (!result.success) throw new Error(result.error.message);
    const subscription = result.data;
    if (subscription?.provider !== "paddle" || !subscription.providerSubscriptionId) {
      return errorJsonMessage(c, { status: HttpStatusCodes.NOT_FOUND, message: "Aucun abonnement à gérer." });
    }
    return c.json({ url: await createPaddlePortalUrl(subscription.providerSubscriptionId) }, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec de l'ouverture de l'espace client Paddle: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "La gestion de l'abonnement est indisponible, réessayez plus tard.",
    });
  }
};

export const getStatusHandler: AppRouteHandler<GetStatus> = async (c) => {
  const userId = c.var.user.id;

  const result = await queries.getOwnSubscription(userId);
  if (!result.success) {
    c.var.logger.error(`Échec de la lecture du statut d'abonnement: ${result.error.message}`);
    return errorJsonMessage(c, { status: HttpStatusCodes.INTERNAL_SERVER_ERROR, message: "Erreur interne" });
  }

  const sub = result.data;
  return c.json(
    {
      isPro: sub?.isPro ?? false,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
    },
    HttpStatusCodes.OK,
  );
};

// Liste explicite : un événement inconnu est ignoré, jamais traité comme un succès.
const PRO_GRANTING_EVENTS = new Set(["payment.success", "subscription.active", "subscription.renewed"]);
const PRO_REVOKING_EVENTS = new Set(["subscription.cancelled", "subscription.expired", "payment.failed"]);

export const monerooWebhookHandler: AppRouteHandler<MonerooWebhook> = async (c) => {
  // Corps brut requis pour la vérification HMAC, pas c.req.valid("json").
  const rawBody = await c.req.text();
  const signature = c.req.header("x-moneroo-signature");

  if (!verifyMonerooSignature(rawBody, signature)) {
    c.var.logger.warn("Webhook Moneroo reçu avec une signature invalide — ignoré.");
    return errorJsonMessage(c, { status: HttpStatusCodes.FORBIDDEN, message: "Signature invalide" });
  }

  let payload: { event?: string; data?: { metadata?: { userId?: string }; id?: string; ends_at?: string } };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return errorJsonMessage(c, { status: HttpStatusCodes.INTERNAL_SERVER_ERROR, message: "JSON invalide" });
  }

  const event = payload.event;
  const userId = payload.data?.metadata?.userId;

  if (!event || !userId) {
    c.var.logger.warn(`Webhook Moneroo sans event ou metadata.userId — ignoré (event=${event})`);
    return c.json({ received: true }, HttpStatusCodes.OK);
  }

  const exists = await queries.userExists(userId);
  if (!exists.success || !exists.data) {
    c.var.logger.warn(`Webhook Moneroo référence un userId inconnu: ${userId}`);
    return c.json({ received: true }, HttpStatusCodes.OK);
  }

  if (PRO_GRANTING_EVENTS.has(event)) {
    await queries.upsertSubscriptionStatus({
      userId,
      isPro: true,
      provider: "moneroo",
      providerSubscriptionId: payload.data?.id,
      currentPeriodEnd: payload.data?.ends_at ? new Date(payload.data.ends_at) : undefined,
    });
  } else if (PRO_REVOKING_EVENTS.has(event)) {
    await queries.upsertSubscriptionStatus({ userId, isPro: false, provider: "moneroo" });
  }

  return c.json({ received: true }, HttpStatusCodes.OK);
};

// past_due : paiement échoué, Paddle relance le client. Il garde l'accès entre-temps.
const PADDLE_GRANTING_STATUSES = new Set(["active", "trialing", "past_due"]);

export const paddleWebhookHandler: AppRouteHandler<PaddleWebhook> = async (c) => {
  const rawBody = await c.req.text();
  if (!verifyPaddleSignature(rawBody, c.req.header("paddle-signature"))) {
    c.var.logger.warn("Webhook Paddle reçu avec une signature invalide — ignoré.");
    return errorJsonMessage(c, { status: HttpStatusCodes.FORBIDDEN, message: "Signature invalide" });
  }

  const received = () => c.json({ received: true }, HttpStatusCodes.OK);
  // Une réponse 500 fait renvoyer l'événement par Paddle un peu plus tard.
  const retryLater = (reason: string) => {
    c.var.logger.error(`Webhook Paddle à renvoyer: ${reason}`);
    return errorJsonMessage(c, { status: HttpStatusCodes.INTERNAL_SERVER_ERROR, message: "Erreur interne" });
  };

  const event = JSON.parse(rawBody) as { event_type?: string; data?: { id?: string } };
  if (!event.event_type?.startsWith("subscription.") || !event.data?.id) return received();

  let subscription: PaddleSubscription;
  try {
    subscription = await getPaddleSubscription(event.data.id);
  } catch (error) {
    return retryLater(String(error));
  }

  const userId = subscription.custom_data?.user_id;
  if (!userId) {
    c.var.logger.warn(`Abonnement Paddle ${subscription.id} sans user_id — ignoré.`);
    return received();
  }
  const exists = await queries.userExists(userId);
  if (!exists.success) return retryLater(exists.error.message);
  if (!exists.data) {
    c.var.logger.warn(`Webhook Paddle référence un userId inconnu: ${userId}`);
    return received();
  }

  const isPro = PADDLE_GRANTING_STATUSES.has(subscription.status);
  if (!isPro) {
    // La fin d'un ancien abonnement ne doit pas couper celui qui l'a remplacé.
    const current = await queries.getOwnSubscription(userId);
    if (!current.success) return retryLater(current.error.message);
    if (current.data && current.data.providerSubscriptionId !== subscription.id) return received();
  }

  const saved = await queries.upsertSubscriptionStatus({
    userId,
    isPro,
    provider: "paddle",
    providerSubscriptionId: subscription.id,
    currentPeriodEnd: subscription.current_billing_period
      ? new Date(subscription.current_billing_period.ends_at)
      : undefined,
  });
  return saved.success ? received() : retryLater(saved.error.message);
};
