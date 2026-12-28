import { createRouter } from "@/lib/create-app";
import { getPlaceDetails, searchPlaces } from "@/lib/places";
import { rateLimit } from "@/lib/rate-limit";
import { authMiddleware } from "@/middlewares/auth.middlewares";

// Recherche de lieux côté serveur : la clé Google ne quitte jamais le serveur.
const placesRouter = createRouter();
placesRouter.use("/places/*", authMiddleware);
// Une recherche part à chaque pause de frappe : large pour un humain, mais borne
// la consommation des crédits.
placesRouter.use("/places/*", rateLimit({ max: 200, windowMs: 10 * 60 * 1000 }));

placesRouter.get("/places/autocomplete", async (c) => {
  const input = c.req.query("input")?.trim() ?? "";
  if (input.length < 3) return c.json({ predictions: [] });

  const lat = Number.parseFloat(c.req.query("lat") ?? "");
  const lng = Number.parseFloat(c.req.query("lng") ?? "");
  const near = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;

  const lang = c.req.query("lang") === "en" ? "en" : "fr";

  try {
    return c.json({ predictions: await searchPlaces(input, near, lang) });
  } catch (error) {
    console.error("[places] Recherche impossible:", error instanceof Error ? error.message : "erreur inconnue");
    return c.json({ predictions: [] }, 502);
  }
});

placesRouter.get("/places/details", async (c) => {
  const placeId = c.req.query("placeId");
  if (!placeId) return c.json({ error: "placeId manquant" }, 400);

  try {
    const place = await getPlaceDetails(placeId);
    return place ? c.json(place) : c.json({ error: "Lieu introuvable" }, 404);
  } catch (error) {
    console.error("[places] Détails impossibles:", error instanceof Error ? error.message : "erreur inconnue");
    return c.json({ error: "Lieu introuvable" }, 502);
  }
});

export default placesRouter;
