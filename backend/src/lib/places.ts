import env from "@/lib/env";

export interface PlacePrediction { placeId: string; label: string }
export interface PlaceDetails { latitude: number; longitude: number; label: string }
interface Near { lat: number; lng: number }

export type PlaceLanguage = "fr" | "en";

const TIMEOUT_MS = 3500;
const CACHE_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 1000;
const GOOGLE_RETRY_MS = 60 * 60 * 1000;
const PHOTON_RETRY_MS = 5 * 60 * 1000;

const cache = new Map<string, { at: number; predictions: PlacePrediction[] }>();
/** Google refuse tout sans facturation : inutile de le rappeler à chaque frappe. */
let googlePausedUntil = 0;
let photonPausedUntil = 0;

/** Google s'il est utilisable, puis Geoapify, puis Photon (gratuit, mais sans garantie). */
export async function searchPlaces(input: string, near?: Near, lang: PlaceLanguage = "fr"): Promise<PlacePrediction[]> {
  // Position arrondie à ~1 km : assez pour classer les lieux du quartier,
  // sans transmettre la position exacte de l'utilisateur.
  const area = near && { lat: Number(near.lat.toFixed(2)), lng: Number(near.lng.toFixed(2)) };
  const query = input.trim().replace(/\s+/g, " ").slice(0, 120);
  const key = `${query.toLowerCase()}|${area?.lat}|${area?.lng}|${lang}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.predictions;

  let predictions = (await searchGoogle(query, lang, area)) ?? (await searchGeoapify(query, lang, area));
  if (predictions === null) {
    predictions = await searchPhoton(query, lang, area);
  } else if (predictions.length === 0) {
    // Photon comprend mieux les mots incomplets (« gare du n »).
    predictions = await searchPhoton(query, lang, area).catch(() => []);
  } else if (area && !predictions.some((p) => isAround(p, area))) {
    // Rien près d'ici : un sigle local (« MEF ») passe après des villages lointains
    // au nom voisin. Photon, limité aux environs, le retrouve.
    const local = (await searchPhoton(query, lang, area, true).catch(() => [])).filter((p) => isAround(p, area));
    const labels = new Set(local.map((p) => p.label));
    predictions = [...local, ...predictions.filter((p) => !labels.has(p.label))].slice(0, 8);
  }

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), predictions });
  return predictions;
}

/** Rend null si Google n'est pas utilisable. */
async function searchGoogle(input: string, lang: PlaceLanguage, near?: Near): Promise<PlacePrediction[] | null> {
  if (Date.now() < googlePausedUntil) return null;

  const url = new URL("https://maps.googleapis.com/maps/api/place/autocomplete/json");
  url.searchParams.set("input", input);
  url.searchParams.set("key", env.GOOGLE_PLACES_API_KEY);
  url.searchParams.set("language", lang);
  if (near) {
    url.searchParams.set("location", `${near.lat},${near.lng}`);
    url.searchParams.set("radius", "50000");
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = (await res.json()) as {
      predictions?: { place_id: string; description: string }[];
      status: string;
      error_message?: string;
    };
    if (data.status === "OK" || data.status === "ZERO_RESULTS") {
      return (data.predictions ?? []).map((p) => ({ placeId: p.place_id, label: p.description }));
    }
    console.error(`[places] Google a répondu ${data.status}: ${data.error_message ?? "pas de détail fourni"}`);
  } catch (error) {
    console.error("[places] Google injoignable:", error instanceof Error ? error.message : "erreur inconnue");
  }
  googlePausedUntil = Date.now() + GOOGLE_RETRY_MS;
  return null;
}

/** Coordonnées déjà connues : l'identifiant les porte, sans second appel. */
function toPrediction(lat: number, lng: number, label: string): PlacePrediction {
  return { placeId: `osm:${lat},${lng}:${label}`, label };
}

/** Vrai si le lieu est à moins de 50 km. Un identifiant Google ne porte pas de position. */
function isAround(prediction: PlacePrediction, near: Near): boolean {
  const m = /^osm:(-?[\d.]+),(-?[\d.]+):/.exec(prediction.placeId);
  if (!m) return true;
  const dLat = (Number(m[1]) - near.lat) * 111_000;
  const dLng = (Number(m[2]) - near.lng) * 111_000 * Math.cos((near.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng) <= NEARBY_METERS;
}

interface GeoapifyPlace {
  lat: number;
  lon: number;
  address_line1?: string;
  address_line2?: string;
  formatted?: string;
  /** Mètres jusqu'à la position donnée. */
  distance?: number;
  rank?: { importance?: number };
}

const NEARBY_METERS = 50_000;
/** Au-delà, le lieu est assez connu (grande ville) pour passer avant les lieux proches. */
const FAMOUS_IMPORTANCE = 0.6;

/** Rend null si aucune clé n'est configurée ou si le service échoue. */
async function searchGeoapify(input: string, lang: PlaceLanguage, near?: Near): Promise<PlacePrediction[] | null> {
  const apiKey = env.GEOAPIFY_API_KEY;
  if (!apiKey) return null;

  const search = async (type?: "amenity"): Promise<GeoapifyPlace[]> => {
    const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
    url.searchParams.set("text", input);
    url.searchParams.set("format", "json");
    url.searchParams.set("lang", lang);
    url.searchParams.set("limit", "8");
    if (type) url.searchParams.set("type", type);
    if (near) url.searchParams.set("bias", `proximity:${near.lng},${near.lat}`);
    url.searchParams.set("apiKey", apiKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`réponse ${res.status}`);
    return ((await res.json()) as { results?: GeoapifyPlace[] }).results ?? [];
  };

  try {
    // La recherche générale trouve villes et adresses mais rate les commerces
    // proches : on la complète par une recherche limitée aux lieux publics.
    const [general, venues] = await Promise.all([search(), search("amenity")]);
    const byLabel = new Map<string, PlacePrediction>();
    for (const place of rankPlaces(input, general, venues, near !== undefined)) {
      const parts = [place.address_line1, place.address_line2].filter(Boolean).join(", ") || place.formatted;
      const label = [...new Set(parts?.split(", "))].join(", ");
      if (label && !byLabel.has(label)) byLabel.set(label, toPrediction(place.lat, place.lon, label));
    }
    return [...byLabel.values()].slice(0, 8);
  } catch (error) {
    console.error("[places] Geoapify indisponible:", error instanceof Error ? error.message : "erreur inconnue");
    return null;
  }
}

/** Sans accents, majuscules ni ponctuation : « Grand'Place » vaut « grand place ». */
function simplify(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Grandes villes, puis lieux proches, puis le reste ; un nom identique à la recherche passe devant. */
function rankPlaces(input: string, general: GeoapifyPlace[], venues: GeoapifyPlace[], hasPosition: boolean): GeoapifyPlace[] {
  const wanted = simplify(input);
  const importance = (p: GeoapifyPlace) => p.rank?.importance ?? 0;
  const distance = (p: GeoapifyPlace) => p.distance ?? 0;
  const isFamous = (p: GeoapifyPlace) => importance(p) >= FAMOUS_IMPORTANCE;
  const isNearby = (p: GeoapifyPlace) => distance(p) <= NEARBY_METERS;
  const score = (p: GeoapifyPlace) => {
    const name = simplify(p.address_line1 ?? "");
    return importance(p) + (name === wanted ? 2 : name.startsWith(wanted) ? 0.2 : 0);
  };
  // Entre deux lieux proches, le plus près gagne, sauf si son nom correspond moins bien.
  const nearScore = (p: GeoapifyPlace) => score(p) - Math.min(distance(p) / 10_000, 1);
  // À 1000 km et plus, l'éloignement pèse autant que la notoriété maximale.
  const farScore = (p: GeoapifyPlace) => score(p) - Math.min(distance(p) / 1_000_000, 1);

  const others = general.filter((p) => !isFamous(p));
  // Une rue peut remplir la liste avec tous ses numéros : on en garde deux.
  const addresses = others.filter(isNearby).slice(0, hasPosition ? 2 : undefined);
  return [
    ...general.filter(isFamous),
    ...[...addresses, ...venues.filter(isNearby)].sort((a, b) => nearScore(b) - nearScore(a)),
    ...[...others, ...venues].filter((p) => !isNearby(p)).sort((a, b) => farScore(b) - farScore(a)),
  ];
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Partial<Record<"name" | "housenumber" | "street" | "district" | "city" | "country", string>>;
}

async function searchPhoton(input: string, lang: PlaceLanguage, near?: Near, onlyLocal = false): Promise<PlacePrediction[]> {
  if (Date.now() < photonPausedUntil) throw new Error("Photon est en pause après un échec");

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", input);
  url.searchParams.set("lang", lang);
  url.searchParams.set("limit", "8");
  if (near) {
    url.searchParams.set("lat", String(near.lat));
    url.searchParams.set("lon", String(near.lng));
    url.searchParams.set("zoom", onlyLocal ? "14" : "11");
    url.searchParams.set("location_bias_scale", onlyLocal ? "0.1" : "0.3");
  }

  const call = () =>
    fetch(url, { headers: { "User-Agent": "actio-backend" }, signal: AbortSignal.timeout(TIMEOUT_MS) });

  let res = await call().catch((error) => {
    photonPausedUntil = Date.now() + PHOTON_RETRY_MS;
    throw error;
  });
  // Le service refuse les demandes trop rapprochées : une seconde chance suffit souvent.
  if (res.status === 429 || res.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    res = await call();
  }
  if (!res.ok) throw new Error(`Photon a répondu ${res.status}`);

  const { features } = (await res.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  const predictions: PlacePrediction[] = [];
  for (const { geometry, properties: p } of features) {
    const street = [p.housenumber, p.street].filter(Boolean).join(" ");
    const label = [...new Set([p.name, street, p.district, p.city, p.country].filter(Boolean))].join(", ");
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const [lng, lat] = geometry.coordinates;
    predictions.push(toPrediction(lat, lng, label));
  }
  return predictions;
}

/** Rend null si le lieu est introuvable. */
export async function getPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  const osm = /^osm:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?):(.+)$/.exec(placeId);
  if (osm) return { latitude: Number(osm[1]), longitude: Number(osm[2]), label: osm[3]! };

  const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
  url.searchParams.set("place_id", placeId);
  url.searchParams.set("fields", "geometry,formatted_address,name");
  url.searchParams.set("language", "fr");
  url.searchParams.set("key", env.GOOGLE_PLACES_API_KEY);

  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const data = (await res.json()) as {
    result?: { geometry?: { location?: { lat: number; lng: number } }; formatted_address?: string; name?: string };
    status: string;
    error_message?: string;
  };
  const location = data.result?.geometry?.location;
  if (data.status !== "OK" || !location) {
    console.error(`[places] Google a répondu ${data.status}: ${data.error_message ?? "pas de détail fourni"}`);
    return null;
  }
  return {
    latitude: location.lat,
    longitude: location.lng,
    label: [data.result?.name, data.result?.formatted_address].filter(Boolean).join(", "),
  };
}
