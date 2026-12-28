import env from "./env";

// API REST Resend, sans SDK. Échoue si non configuré : sinon l'app annoncerait
// un e-mail qui n'est jamais parti.
export default async function sendEmail(
  to: string,
  subject: string,
  text: string,
  html?: string,
): Promise<void> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new Error("E-mail non envoyé : RESEND_API_KEY ou EMAIL_FROM manque.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend a refusé l'envoi de l'email (${response.status}): ${body}`);
  }
}
