import { createHmac, timingSafeEqual } from "node:crypto";

import env from "@/lib/env";

// Paddle Billing (Europe et reste du monde) : vendeur officiel, il gère la TVA,
// les factures et les renouvellements. https://developer.paddle.com
export type BillingPeriod = "monthly" | "yearly";

const TIMEOUT_MS = 10_000;
/** Un webhook plus vieux est refusé, pour qu'on ne puisse pas rejouer un ancien envoi. */
const MAX_WEBHOOK_AGE_S = 5 * 60;

export function isPaddleConfigured(): boolean {
  return !!(env.PADDLE_API_KEY && env.PADDLE_CLIENT_TOKEN && env.PADDLE_PRICE_ID_MONTHLY && env.PADDLE_PRICE_ID_YEARLY);
}

/** Compte de test ou réel : la clé l'indique elle-même. */
export function isPaddleSandbox(): boolean {
  return env.PADDLE_API_KEY?.startsWith("pdl_sdbx_") ?? false;
}

async function callPaddle<T>(path: string, body?: unknown): Promise<T> {
  const base = isPaddleSandbox() ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${env.PADDLE_API_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Paddle a répondu ${response.status}: ${await response.text()}`);
  return ((await response.json()) as { data: T }).data;
}

/**
 * Prépare un paiement et rend l'adresse de notre page de paiement. L'essai
 * gratuit se règle sur les prix, dans Paddle.
 */
export async function createPaddleCheckout(params: {
  userId: string;
  email: string;
  returnUrl: string;
  billingPeriod: BillingPeriod;
}): Promise<string> {
  if (!isPaddleConfigured()) throw new Error("Paddle n'est pas configuré (variables PADDLE_* manquantes)");

  const transaction = await callPaddle<{ id: string }>("/transactions", {
    items: [{
      price_id: params.billingPeriod === "yearly" ? env.PADDLE_PRICE_ID_YEARLY : env.PADDLE_PRICE_ID_MONTHLY,
      quantity: 1,
    }],
    custom_data: { user_id: params.userId }, // recopié par Paddle sur l'abonnement
  });

  const url = new URL("/api/subscriptions/pay", env.PUBLIC_BASE_URL);
  url.searchParams.set("txn", transaction.id);
  url.searchParams.set("returnUrl", params.returnUrl);
  // Après le # : lu par la page, jamais envoyé au serveur ni écrit dans ses logs.
  url.hash = new URLSearchParams({ email: params.email }).toString();
  return url.toString();
}

export interface PaddleSubscription {
  id: string;
  customer_id: string;
  status: "active" | "trialing" | "past_due" | "paused" | "canceled";
  custom_data: { user_id?: string } | null;
  current_billing_period: { ends_at: string } | null;
}

/** État actuel : les webhooks peuvent arriver dans le désordre, l'API fait foi. */
export function getPaddleSubscription(id: string): Promise<PaddleSubscription> {
  return callPaddle<PaddleSubscription>(`/subscriptions/${encodeURIComponent(id)}`);
}

/** Page Paddle où le client change de carte, télécharge ses factures ou arrête son abonnement. */
export async function createPaddlePortalUrl(subscriptionId: string): Promise<string> {
  const { customer_id } = await getPaddleSubscription(subscriptionId);
  const session = await callPaddle<{ urls: { general: { overview: string } } }>(
    `/customers/${encodeURIComponent(customer_id)}/portal-sessions`,
    { subscription_ids: [subscriptionId] },
  );
  return session.urls.general.overview;
}

/** Arrêt immédiat, sans nouveau prélèvement. */
export async function cancelPaddleSubscription(subscriptionId: string): Promise<void> {
  const { status } = await getPaddleSubscription(subscriptionId);
  if (status === "canceled") return;
  await callPaddle(`/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { effective_from: "immediately" });
}

/** En-tête « ts=…;h1=… » : HMAC-SHA256 de « ts:corps brut ». */
export function verifyPaddleSignature(rawBody: string, header: string | undefined, now = Date.now()): boolean {
  if (!header || !env.PADDLE_WEBHOOK_SECRET) return false;

  const parts = header.split(";").map((part) => part.split("="));
  const ts = parts.find(([key]) => key === "ts")?.[1];
  if (!ts || !(Math.abs(now / 1000 - Number(ts)) <= MAX_WEBHOOK_AGE_S)) return false;

  const expected = createHmac("sha256", env.PADDLE_WEBHOOK_SECRET).update(`${ts}:${rawBody}`).digest();
  // Plusieurs h1 possibles pendant un changement de secret.
  return parts.some(([key, value]) => {
    if (key !== "h1" || !value) return false;
    const received = Buffer.from(value, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}
