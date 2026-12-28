import { OpenAPIHono } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { HTTPException } from "hono/http-exception";
import { serveEmojiFavicon } from "stoker/middlewares";
import notFound from "stoker/middlewares/not-found";
import { defaultHook } from "stoker/openapi";

import env from "@/lib/env";
import type { AppBindings } from "@/lib/types";
import pinoLogger from "@/middlewares/pino-logger";

export function createRouter() {
  return new OpenAPIHono<AppBindings>({ defaultHook });
}

export function createApp() {
  const app = createRouter();

  app.use(secureHeaders({
    // La page de paiement Paddle ouvre des fenêtres (PayPal, 3-D Secure) et
    // Paddle vérifie le domaine d'où elle vient.
    crossOriginOpenerPolicy: "same-origin-allow-popups",
    referrerPolicy: "strict-origin-when-cross-origin",
  }));

  // Sans ça, n'importe quel POST peut envoyer un corps arbitrairement gros
  // (coût OpenRouter, mémoire). 5 Mo couvre largement un enregistrement
  // vocal de quelques secondes en base64.
  app.use(bodyLimit({
    maxSize: 5 * 1024 * 1024,
    onError: (c) => c.json({ message: "Corps de requête trop volumineux", status: 413 }, 413),
  }));

  // CORS seulement si ALLOWED_ORIGIN défini — sinon aucun en-tête CORS,
  // ce qui bloque par défaut les appels depuis un navigateur tiers.
  if (env.ALLOWED_ORIGIN) {
    app.use(
      cors({
        origin: env.ALLOWED_ORIGIN,
        credentials: true,
      }),
    );
  }

  app.notFound(notFound);
  // Le détail (requête SQL, adresses internes) reste dans les logs.
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    c.var.logger?.error(`Erreur non gérée: ${error}`);
    return c.json({ message: "Erreur interne", status: 500 }, 500);
  });
  app.use(pinoLogger());
  app.use(serveEmojiFavicon("✅"));

  return app;
}
