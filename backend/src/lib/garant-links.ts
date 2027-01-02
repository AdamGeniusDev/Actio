import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import env from "@/lib/env";

/** Lien court, et assez long pour ne pas être deviné. Les 8 premiers caractères servent de code sur WhatsApp. */
export function newInviteToken(): string {
  return randomBytes(12).toString("hex");
}

/** Lien que l'utilisateur peut voir et partager : il ne suffit pas pour accepter. */
export function sharedInviteUrl(token: string): string {
  return `${env.PUBLIC_BASE_URL}/g/${token}`;
}

/** Preuve que la personne lit bien la boîte e-mail du garant. */
function proofOf(token: string): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update(`garant-invite:${token}`).digest("base64url");
}

/** À n'écrire que dans un e-mail envoyé au garant : ne jamais le renvoyer à l'app. */
export function garantOnlyUrl(token: string): string {
  return `${sharedInviteUrl(token)}?k=${proofOf(token)}`;
}

export function isGarantProof(token: string, proof: string | undefined): boolean {
  if (!proof) return false;
  const expected = Buffer.from(proofOf(token));
  const received = Buffer.from(proof);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Deux écritures d'une même boîte : majuscules, « +mot », et points chez Gmail. */
function mailbox(email: string): string {
  const [name = "", domain = ""] = email.trim().toLowerCase().split("@");
  const base = name.split("+")[0]!;
  const isGmail = domain === "gmail.com" || domain === "googlemail.com";
  return isGmail ? `${base.replaceAll(".", "")}@gmail.com` : `${base}@${domain}`;
}

export function isSameMailbox(a: string, b: string): boolean {
  return mailbox(a) === mailbox(b);
}
