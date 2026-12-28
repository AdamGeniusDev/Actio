import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, openAPI } from "better-auth/plugins";

import db from "@/drizzle";
import schema from "@/drizzle/schema";
import env from "./env";
import { emailBody, requestLanguage } from "./html";
import sendEmail from "./send-email";

const TEXTS = {
  fr: {
    verify: { title: "Confirmez votre adresse e-mail", lines: ["Bienvenue sur Actio. Confirmez votre adresse pour vous connecter."], button: "Confirmer mon adresse", footer: "Ce lien expire dans 24 heures. Si vous n’avez pas créé de compte, ignorez ce message." },
    reset: { title: "Choisissez un nouveau mot de passe", lines: ["Vous avez demandé à changer le mot de passe de votre compte Actio."], button: "Changer mon mot de passe", footer: "Ce lien expire dans 1 heure. Si vous n’avez rien demandé, ignorez ce message : votre mot de passe ne change pas." },
  },
  en: {
    verify: { title: "Confirm your email address", lines: ["Welcome to Actio. Confirm your address to sign in."], button: "Confirm my address", footer: "This link expires in 24 hours. If you didn’t create an account, ignore this message." },
    reset: { title: "Choose a new password", lines: ["You asked to change the password of your Actio account."], button: "Change my password", footer: "This link expires in 1 hour. If you didn’t ask for this, ignore this message: your password stays the same." },
  },
};

async function sendLink(kind: "verify" | "reset", to: string, url: string, request: Request | undefined): Promise<void> {
  const lang = requestLanguage(request?.headers);
  const { button, ...content } = TEXTS[lang][kind];
  const { text, html } = emailBody(lang, { ...content, button: { label: button, url } });
  await sendEmail(to, `${content.title} · Actio`, text, html);
}

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.PUBLIC_BASE_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    // Un mot de passe changé déconnecte les autres appareils.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }, request) => {
      // Après le # : le jeton n'apparaît ni dans les logs ni dans l'en-tête Referer.
      await sendLink("reset", user.email, `${env.PUBLIC_BASE_URL}/reset-password#token=${encodeURIComponent(token)}`, request);
    },
  },
  emailVerification: {
    expiresIn: 24 * 60 * 60,
    // Se connecter sans avoir confirmé son adresse renvoie le lien.
    sendOnSignIn: true,
    sendVerificationEmail: async ({ user, url }, request) => {
      const link = new URL(url);
      link.searchParams.set("callbackURL", "/email-verified");
      await sendLink("verify", user.email, link.toString(), request);
    },
  },
  // clientId : tableau (un par plateforme) — l'app mobile utilise le flux ID
  // token natif plutôt que la redirection OAuth navigateur.
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  // bearer() : React Native n'a pas de cookie jar — accepte aussi
  // Authorization: Bearer <token>, renouvelé via l'en-tête set-auth-token.
  plugins: [bearer(), openAPI()],
});
