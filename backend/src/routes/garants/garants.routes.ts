import { createRoute, z } from "@hono/zod-openapi";
import * as HttpStatusCodes from "stoker/http-status-codes";
import { jsonContent, jsonContentRequired } from "stoker/openapi/helpers";
import { E164, normalizePhone } from "@/lib/whatsapp";
import { errorSchema } from "@/lib/zod-openapi-error-schema";

const tags = ["Garants"];

// POST /api/garants/invite — auth requise
// Crée un enregistrement de consentement et envoie l'email d'invitation.
export const inviteGarant = createRoute({
  tags,
  method: "post",
  path: "/garants/invite",
  request: {
    body: jsonContentRequired(
      z.object({
        garantEmail: z.email(),
        garantName:  z.string().trim().min(1).max(100),
        /** L'app sait partager le lien elle-même si l'e-mail ne part pas. */
        linkFallback: z.boolean().default(false),
      }),
      "Email et nom du garant à inviter",
    ),
  },
  responses: {
    [HttpStatusCodes.OK]: jsonContent(
      z.object({ status: z.literal("invited"), url: z.url().optional() }),
      "Invitation envoyée",
    ),
    [HttpStatusCodes.BAD_REQUEST]: jsonContent(errorSchema, "Validation"),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
    [HttpStatusCodes.INTERNAL_SERVER_ERROR]: jsonContent(errorSchema, "Erreur"),
  },
});

const phoneSchema = z.string().max(30).transform(normalizePhone).pipe(z.string().regex(E164, "Numéro international attendu"));

// POST /api/garants/invite-link — auth requise
// Même accord, pour WhatsApp : l'app envoie elle-même le lien depuis le compte
// WhatsApp de l'utilisateur, sans message payant.
export const createInviteLink = createRoute({
  tags,
  method: "post",
  path: "/garants/invite-link",
  request: {
    body: jsonContentRequired(
      z.object({
        garantPhone: phoneSchema,
        garantName:  z.string().trim().min(1).max(100),
      }),
      "Numéro et nom du garant à inviter",
    ),
  },
  responses: {
    [HttpStatusCodes.OK]: jsonContent(z.object({ url: z.url() }), "Lien d'invitation"),
    [HttpStatusCodes.BAD_REQUEST]: jsonContent(errorSchema, "Validation"),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
    [HttpStatusCodes.INTERNAL_SERVER_ERROR]: jsonContent(errorSchema, "Erreur"),
    [HttpStatusCodes.SERVICE_UNAVAILABLE]: jsonContent(errorSchema, "WhatsApp pas encore ouvert"),
  },
});

// GET /api/garants/status — auth requise
// Retourne le statut de consentement pour l'e-mail ou le numéro d'un garant.
export const getGarantStatus = createRoute({
  tags,
  method: "get",
  path: "/garants/status",
  request: {
    query: z.object({ email: z.email().optional(), phone: phoneSchema.optional() })
      .refine((q) => q.email || q.phone, { message: "email ou phone attendu" }),
  },
  responses: {
    [HttpStatusCodes.OK]: jsonContent(
      z.object({ status: z.enum(["pending", "accepted", "declined", "not_invited"]) }),
      "Statut du consentement",
    ),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
  },
});

export type InviteGarant    = typeof inviteGarant;
export type CreateInviteLink = typeof createInviteLink;
export type GetGarantStatus = typeof getGarantStatus;
