import { createRoute, z } from "@hono/zod-openapi";
import * as HttpStatusCodes from "stoker/http-status-codes";
import { jsonContent, jsonContentRequired } from "stoker/openapi/helpers";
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
        garantName:  z.string().min(1),
      }),
      "Email et nom du garant à inviter",
    ),
  },
  responses: {
    [HttpStatusCodes.OK]: jsonContent(
      z.object({ status: z.literal("invited") }),
      "Invitation envoyée",
    ),
    [HttpStatusCodes.BAD_REQUEST]: jsonContent(errorSchema, "Validation"),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
    [HttpStatusCodes.INTERNAL_SERVER_ERROR]: jsonContent(errorSchema, "Erreur"),
  },
});

// GET /api/garants/status — auth requise
// Retourne le statut de consentement pour un email garant donné.
export const getGarantStatus = createRoute({
  tags,
  method: "get",
  path: "/garants/status",
  request: { query: z.object({ email: z.email() }) },
  responses: {
    [HttpStatusCodes.OK]: jsonContent(
      z.object({ status: z.enum(["pending", "accepted", "declined", "not_invited"]) }),
      "Statut du consentement",
    ),
    [HttpStatusCodes.UNAUTHORIZED]: jsonContent(errorSchema, "Non authentifié"),
  },
});

// GET /api/garants/consent/accept?token=xxx — public (le garant clique depuis son email)
export const acceptConsent = createRoute({
  tags,
  method: "get",
  path: "/garants/consent/accept",
  request: { query: z.object({ token: z.string() }) },
  responses: {
    [HttpStatusCodes.OK]: { description: "Page HTML de confirmation" },
  },
});

// GET /api/garants/consent/decline?token=xxx — public
export const declineConsent = createRoute({
  tags,
  method: "get",
  path: "/garants/consent/decline",
  request: { query: z.object({ token: z.string() }) },
  responses: {
    [HttpStatusCodes.OK]: { description: "Page HTML de confirmation" },
  },
});

export type InviteGarant    = typeof inviteGarant;
export type GetGarantStatus = typeof getGarantStatus;
export type AcceptConsent   = typeof acceptConsent;
export type DeclineConsent  = typeof declineConsent;
