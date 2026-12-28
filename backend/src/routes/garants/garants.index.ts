import { createRouter } from "@/lib/create-app";
import { authMiddleware } from "@/middlewares/auth.middlewares";
import {
  inviteGarantHandler,
  getGarantStatusHandler,
  acceptConsentHandler,
  declineConsentHandler,
} from "./garants.handlers";
import { inviteGarant, getGarantStatus, acceptConsent, declineConsent } from "./garants.routes";

// Routes publiques — le garant clique depuis son email, pas d'auth requise.
const publicRouter = createRouter()
  .openapi(acceptConsent,  acceptConsentHandler)
  .openapi(declineConsent, declineConsentHandler);

// Routes protégées — l'utilisateur de l'app envoie/consulte des invitations.
const protectedRouter = createRouter();
protectedRouter.use("/garants/invite", authMiddleware);
protectedRouter.use("/garants/status", authMiddleware);
protectedRouter
  .openapi(inviteGarant,      inviteGarantHandler)
  .openapi(getGarantStatus,   getGarantStatusHandler);

const garantsRouter = createRouter()
  .route("/", publicRouter)
  .route("/", protectedRouter);

export default garantsRouter;
