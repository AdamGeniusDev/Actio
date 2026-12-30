import { createRouter } from "@/lib/create-app";
import { authMiddleware } from "@/middlewares/auth.middlewares";
import { rateLimit } from "@/lib/rate-limit";
import { parseMomentsHandler, parseTaskAudioHandler, parseTaskHandler, transcribeAudioHandler } from "./ai.handlers";
import { parseMoments, parseTask, parseTaskAudio, transcribeAudio } from "./ai.routes";

const aiRouter = createRouter().basePath("/");

// Rate-limité : même gratuit, un quota OpenRouter peut être épuisé en boucle.
aiRouter.use("/ai/*", authMiddleware);
aiRouter.use("/ai/*", rateLimit({ max: 20, windowMs: 10 * 60 * 1000 }));

aiRouter
  .openapi(parseMoments,     parseMomentsHandler)
  .openapi(parseTask,        parseTaskHandler)
  .openapi(parseTaskAudio,   parseTaskAudioHandler)
  .openapi(transcribeAudio,  transcribeAudioHandler);

export default aiRouter;
