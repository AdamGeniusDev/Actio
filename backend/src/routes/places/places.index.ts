import { Hono } from "hono";
import env from "@/lib/env";

// Proxy vers Google Places — la clé ne quitte jamais le serveur. Adapte la
// structure de ce fichier (zod-openapi, controller séparé, etc.) si tes
// autres routes suivent un pattern différent de celui-ci.
const placesRouter = new Hono();

placesRouter.get("/places/autocomplete", async (c) => {
  const input = c.req.query("input");
  const lat = c.req.query("lat");
  const lng = c.req.query("lng");

  if (!input || input.trim().length < 3) {
    return c.json({ predictions: [] });
  }

  const url = new URL("https://maps.googleapis.com/maps/api/place/autocomplete/json");
  url.searchParams.set("input", input);
  url.searchParams.set("key", env.GOOGLE_PLACES_API_KEY);
  url.searchParams.set("language", "fr");
//   url.searchParams.set("components", "country:bj"). (il s'agit donc ici de la restriction géographique, mais je ne l'ai pas activée pour que la recherche soit plus large)
  if (lat && lng) {
    url.searchParams.set("location", `${lat},${lng}`);
    url.searchParams.set("radius", "50000");
  }

  const res = await fetch(url.toString());
  const data = (await res.json()) as {
    predictions: { place_id: string; description: string }[];
    status: string;
  };

  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    console.error(`[places] Google a répondu ${data.status}`);
    return c.json({ predictions: [] }, 502);
  }

  return c.json({
    predictions: data.predictions.map((p) => ({ placeId: p.place_id, label: p.description })),
  });
});

placesRouter.get("/places/details", async (c) => {
  const placeId = c.req.query("placeId");
  if (!placeId) return c.json({ error: "placeId manquant" }, 400);

  const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
  url.searchParams.set("place_id", placeId);
  url.searchParams.set("fields", "geometry,formatted_address,name");
  url.searchParams.set("key", env.GOOGLE_PLACES_API_KEY);

  const res = await fetch(url.toString());
  const data = (await res.json()) as {
    result?: { geometry?: { location?: { lat: number; lng: number } }; formatted_address?: string; name?: string };
    status: string;
  };

  if (data.status !== "OK" || !data.result?.geometry?.location) {
    return c.json({ error: "Lieu introuvable" }, 404);
  }

  return c.json({
    latitude: data.result.geometry.location.lat,
    longitude: data.result.geometry.location.lng,
    label: data.result.name
      ? `${data.result.name}, ${data.result.formatted_address}`
      : data.result.formatted_address,
  });
});

export default placesRouter;