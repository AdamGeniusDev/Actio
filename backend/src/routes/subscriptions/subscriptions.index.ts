import { createRouter } from "@/lib/create-app";
import { rateLimit } from "@/lib/rate-limit";
import { authMiddleware } from "@/middlewares/auth.middlewares";
import {
  createCheckoutHandler,
  getStatusHandler,
  monerooWebhookHandler,
  paddleWebhookHandler,
} from "./subscriptions.handlers";
import { isAppUrl, payPage, returnPage } from "./subscriptions.pages";
import { createCheckout, getStatus, monerooWebhook, paddleWebhook } from "./subscriptions.routes";

// Routeur public isolé (pas authMiddleware) pour qu'un webhook ne puisse
// jamais se retrouver protégé par erreur lors d'un futur refactor.
const publicRouter = createRouter()
  .openapi(monerooWebhook, monerooWebhookHandler)
  .openapi(paddleWebhook, paddleWebhookHandler);

// Les prestataires exigent une adresse HTTPS de retour : cette page rouvre
// ensuite l'app. Publique, car c'est le navigateur du client qui l'ouvre.
publicRouter.on("GET", "/subscriptions/callback", (c) => {
  const appUrl = c.req.query("returnUrl");
  if (!isAppUrl(appUrl)) return c.text("Invalid returnUrl", 400);
  return c.html(returnPage(pageLanguage(c.req.header("accept-language")), appUrl));
});

publicRouter.on("GET", "/subscriptions/pay", (c) => {
  const returnUrl = c.req.query("returnUrl");
  return c.html(payPage(
    pageLanguage(c.req.header("accept-language")),
    c.req.query("txn"),
    isAppUrl(returnUrl) ? returnUrl : undefined,
  ));
});

function pageLanguage(header: string | undefined): "fr" | "en" {
  return header?.toLowerCase().startsWith("en") ? "en" : "fr";
}

const protectedRouter = createRouter();
// Chemins précis : un use() sans chemin s'appliquerait aux routes de tous les
// routeurs montés ensuite dans app.ts, y compris les webhooks publics.
protectedRouter.use("/subscriptions/checkout", authMiddleware);
protectedRouter.use("/subscriptions/status", authMiddleware);
// Limité sur la création de checkout uniquement — getStatus est sondé
// toutes les 2s par l'écran de succès (cf. hooks/api/useSubscription.ts côté app).
// 5 tentatives / minute : assez généreux pour les relances légitimes, protège quand même.
protectedRouter.use("/subscriptions/checkout", rateLimit({ max: 5, windowMs: 60 * 1000 }));
protectedRouter
  .openapi(createCheckout, createCheckoutHandler)
  .openapi(getStatus, getStatusHandler);

const subscriptionsRouter = createRouter()
  .route("/", publicRouter)
  .route("/", protectedRouter);

export default subscriptionsRouter;
