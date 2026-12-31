import env from "./env";

// API REST de Brevo ou de Resend, sans SDK. Échoue si aucun n'est configuré : sinon
// l'app annoncerait un e-mail qui n'est jamais parti. L'adresse d'essai de Resend
// (resend.dev) n'écrit qu'au propriétaire du compte.
export default async function sendEmail(
  to: string,
  subject: string,
  text: string,
  html?: string,
): Promise<void> {
  if (env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: { "content-type": "application/json", "api-key": env.BREVO_API_KEY },
      body: JSON.stringify({
        sender: { name: "Actio", email: env.BREVO_SENDER_EMAIL },
        to: [{ email: to }],
        subject,
        textContent: text,
        ...(html ? { htmlContent: html } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Brevo a refusé l'envoi de l'e-mail (${response.status}): ${await response.text()}`);
    return;
  }

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new Error("E-mail non envoyé : ni Brevo ni Resend n'est configuré.");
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
