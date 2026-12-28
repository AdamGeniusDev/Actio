import env from "@/lib/env";
import { isPaddleSandbox } from "@/lib/paddle";

/** Seule l'app peut être rouverte : une autre adresse servirait à piéger quelqu'un. */
export function isAppUrl(url: string | undefined): url is string {
  return !!url && /^(actio|exp\+actio):\/\//.test(url);
}

/** Valeur insérée dans un <script> sans pouvoir en sortir. */
function toScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function layout(lang: "fr" | "en", body: string): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Actio Pro</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 21px; padding: 21px; box-sizing: border-box; font: 16px/1.5 system-ui, sans-serif; text-align: center; background: #fff; color: #222; }
a, button { font: inherit; color: inherit; padding: 13px 21px; border: 1px solid currentColor; border-radius: 13px; background: none; text-decoration: none; }
[hidden] { display: none; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

const TEXTS = {
  fr: { loading: "Ouverture du paiement…", closed: "Le paiement n’est pas terminé.", retry: "Reprendre", failed: "Le paiement ne s’ouvre pas. Vérifiez votre connexion, puis réessayez.", back: "Revenir dans Actio", done: "Merci. Vous pouvez revenir dans l’app." },
  en: { loading: "Opening payment…", closed: "Your payment isn’t complete.", retry: "Resume", failed: "The payment won’t open. Check your connection and try again.", back: "Back to Actio", done: "Thank you. You can go back to the app." },
};

/**
 * Page de paiement. Sert aussi de « default payment link » dans Paddle : ses
 * e-mails l'ouvrent avec ?_ptxn=…, que Paddle.js prend en charge tout seul.
 */
export function payPage(lang: "fr" | "en", txn: string | undefined, returnUrl: string | undefined): string {
  const text = TEXTS[lang];
  const successUrl = returnUrl
    ? `${new URL("/api/subscriptions/callback", env.PUBLIC_BASE_URL)}?${new URLSearchParams({ returnUrl })}`
    : undefined;

  return layout(lang, `<p id="message">${text.loading}</p>
<button id="retry" hidden>${text.retry}</button>
<script src="https://cdn.paddle.com/paddle/v2/paddle.js"></script>
<script>
const text = ${toScript(text)}, txn = ${toScript(txn ?? null)}, successUrl = ${toScript(successUrl ?? null)};
const message = document.getElementById("message"), retry = document.getElementById("retry");
const email = new URLSearchParams(location.hash.slice(1)).get("email");
let completed = false;
function show(label) { message.textContent = label; retry.hidden = false; }
function open() {
  retry.hidden = true;
  message.textContent = text.loading;
  Paddle.Checkout.open({
    transactionId: txn,
    ...(email ? { customer: { email } } : {}),
    settings: { locale: ${toScript(lang)}, ...(successUrl ? { successUrl } : {}) },
  });
}
if (!window.Paddle) {
  show(text.failed);
  retry.onclick = () => location.reload();
} else {
  ${isPaddleSandbox() ? "Paddle.Environment.set(\"sandbox\");" : ""}
  Paddle.Initialize({
    token: ${toScript(env.PADDLE_CLIENT_TOKEN ?? "")},
    eventCallback(event) {
      if (event.name === "checkout.completed") completed = true;
      if (event.name === "checkout.closed") completed ? (message.textContent = text.done) : show(text.closed);
      if (event.name === "checkout.error") show(text.failed);
    },
  });
  retry.onclick = () => (txn ? open() : location.reload());
  if (txn) open();
}
</script>`);
}

/** Rouvre l'app après le paiement, avec un bouton si le téléphone bloque l'ouverture automatique. */
export function returnPage(lang: "fr" | "en", appUrl: string): string {
  const text = TEXTS[lang];
  return layout(lang, `<p>${text.done}</p>
<a href="${escapeHtml(appUrl)}">${text.back}</a>
<script>location.replace(${toScript(appUrl)});</script>`);
}
