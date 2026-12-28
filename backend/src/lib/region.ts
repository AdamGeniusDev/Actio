// countryCode vient du client (locale de l'appareil) — heuristique de
// routage, pas une donnée de sécurité.
export type PaymentProvider = "moneroo" | "paddle";

// Pays couverts par Moneroo (Afrique) — cf. docs Moneroo "Available-methods".
const MONEROO_COUNTRIES = new Set([
  "BJ", "BF", "CI", "GW", "ML", "NE", "SN", "TG",
  "CM", "CF", "CG", "GA", "GQ", "TD",
  "NG", "GH", "KE", "TZ", "UG", "RW", "ZM", "MW", "GN", "CD", "ZA",
]);

export function resolvePaymentProvider(countryCode: string | undefined): PaymentProvider {
  // Pays inconnu : Paddle, qui couvre le plus de pays.
  return countryCode && MONEROO_COUNTRIES.has(countryCode.toUpperCase()) ? "moneroo" : "paddle";
}
