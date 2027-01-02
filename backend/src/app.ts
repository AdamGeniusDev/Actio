import { createApp, createRouter } from "@/lib/create-app";
import configureOpenAPI from "@/lib/configure-openapi";
import { auth } from "@/lib/auth";
import env from "@/lib/env";
import { startDispatcher } from "@/lib/alert-dispatcher";
import accountRouter from "@/routes/account/account.index";
import aiRouter from "@/routes/ai/ai.index";
import notificationsRouter from "@/routes/notifications/notifications.index";
import subscriptionsRouter from "@/routes/subscriptions/subscriptions.index";
import garantsRouter, { inviteLinkRouter } from "@/routes/garants/garants.index";
import placesRouter from "@/routes/places/places.index";
import whatsappRouter from "@/routes/whatsapp/whatsapp.index";
import siteRouter from "@/routes/site/site.index";

const app = createApp();

configureOpenAPI(app);

// better-auth gère lui-même tout /api/auth/* (login, signup, sessions,
// vérification email, et son propre schéma OpenAPI via le plugin openAPI()).
app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

// Toutes les routes "métier" sont préfixées par /api pour rester distinctes
// du namespace /api/auth ci-dessus.
const apiRouter = createRouter()
  .route("/", whatsappRouter)
  .route("/", notificationsRouter)
  .route("/", aiRouter)
  .route("/", subscriptionsRouter)
  .route("/", garantsRouter)
  .route("/", placesRouter)
  .route("/", accountRouter);

app.route("/api", apiRouter);
app.route("/", inviteLinkRouter);
app.route("/", siteRouter);

startDispatcher();

console.log(`🚀 Actio backend démarré sur le port ${env.PORT}`);
console.log(`📚 Documentation interactive : ${env.PUBLIC_BASE_URL}/doc`);

export default {
  port: env.PORT,
  fetch: app.fetch,
};
