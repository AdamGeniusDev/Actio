import { createRouter } from "@/lib/create-app";
import { pageLanguage } from "@/lib/html";
import { rateLimit } from "@/lib/rate-limit";
import { authMiddleware } from "@/middlewares/auth.middlewares";
import {
  answerConsentHandler,
  contactCardHandler,
  createInviteLinkHandler,
  getGarantStatusHandler,
  inviteGarantHandler,
  sendConfirmationHandler,
  showConsentHandler,
} from "./garants.handlers";
import { tooManyEmailsPage } from "./garants.pages";
import { createInviteLink, getGarantStatus, inviteGarant } from "./garants.routes";

// Pages publiques : le garant arrive depuis son e-mail, sans compte.
const publicRouter = createRouter();
publicRouter.get("/garants/consent", showConsentHandler);
publicRouter.post("/garants/consent/accept", answerConsentHandler("accepted"));
publicRouter.post("/garants/consent/decline", answerConsentHandler("declined"));

// Limité par invitation : personne ne doit pouvoir inonder la boîte du garant.
publicRouter.post(
  "/garants/consent/send",
  rateLimit({
    max: 3,
    windowMs: 60 * 60 * 1000,
    key: (c) => c.req.query("token"),
    onLimit: (c) => c.html(tooManyEmailsPage(pageLanguage(c)), 429),
  }),
  sendConfirmationHandler,
);

publicRouter.get("/garants/actio.vcf", contactCardHandler);

// Routes protégées — l'utilisateur de l'app envoie/consulte des invitations.
const protectedRouter = createRouter();
protectedRouter.use("/garants/invite", authMiddleware);
protectedRouter.use("/garants/invite-link", authMiddleware);
protectedRouter.use("/garants/status", authMiddleware);
// Chaque appel envoie un e-mail à une adresse choisie par l'utilisateur.
protectedRouter.use("/garants/invite", rateLimit({ max: 10, windowMs: 60 * 60 * 1000 }));
protectedRouter.use("/garants/invite-link", rateLimit({ max: 20, windowMs: 60 * 60 * 1000 }));
protectedRouter
  .openapi(inviteGarant,      inviteGarantHandler)
  .openapi(createInviteLink,  createInviteLinkHandler)
  .openapi(getGarantStatus,   getGarantStatusHandler);

const garantsRouter = createRouter()
  .route("/", publicRouter)
  .route("/", protectedRouter);

// Lien court partagé par l'utilisateur, à la racine du site.
export const inviteLinkRouter = createRouter();
inviteLinkRouter.get("/g/logo.png", async (c) => c.body(await Bun.file(new URL("./logo.png", import.meta.url)).arrayBuffer(), 200, {
  "content-type": "image/png",
  "cache-control": "public, max-age=86400",
}));
inviteLinkRouter.get("/g/:token", showConsentHandler);

export default garantsRouter;
