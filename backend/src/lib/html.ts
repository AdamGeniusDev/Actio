import type { Context } from "hono";

export type Lang = "fr" | "en";

/** Langue du navigateur ou de l'app ; ?lang=fr|en l'emporte. */
export function requestLanguage(headers: Headers | undefined): Lang {
  const header = headers?.get("accept-language");
  return !header || header.toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function pageLanguage(c: Context): Lang {
  const chosen = c.req.query("lang");
  return chosen === "fr" || chosen === "en" ? chosen : requestLanguage(c.req.raw.headers);
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

const PAGE_STYLE = `
:root { color-scheme: light dark; --bg: #EFF4F3; --surface: #fff; --text: #0E272B; --muted: #4C6367; --primary: #E57B45; --link: #A3481D; --on: #1F0C00; --line: #CFDCDA; --danger: #B5123E; }
@media (prefers-color-scheme: dark) { :root { --bg: #080D14; --surface: #121E2E; --text: #F0F6FF; --muted: #8BA3BE; --primary: #E57B45; --link: #E57B45; --on: #1F0C00; --line: #1E3048; --danger: #FF8A80; } }
* { box-sizing: border-box; }
body { margin: 0; padding: 34px 21px; background: var(--bg); color: var(--text); font: 17px/1.6 system-ui, sans-serif; }
main { max-width: 680px; margin: 0 auto; }
h1 { font-size: 30px; line-height: 1.2; margin: 0 0 13px; text-wrap: balance; }
h2 { font-size: 20px; margin: 34px 0 8px; }
p, ul { margin: 0 0 13px; }
a { color: var(--link); }
.muted { color: var(--muted); }
.error { color: var(--danger); }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: 21px; padding: 34px 21px; }
.narrow { max-width: 440px; }
.actions { display: grid; gap: 13px; margin-top: 21px; }
button, .button { display: block; width: 100%; padding: 13px 21px; border: 1px solid var(--primary); border-radius: 13px; font: inherit; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; background: var(--primary); color: var(--on); }
button.secondary { background: none; border-color: var(--link); color: var(--link); }
button:disabled { opacity: .6; }
label { display: block; margin: 13px 0 5px; }
input { width: 100%; padding: 13px; border: 1px solid var(--line); border-radius: 13px; font: inherit; background: var(--bg); color: var(--text); }
nav { display: flex; flex-wrap: wrap; gap: 5px 21px; margin-top: 55px; padding-top: 21px; border-top: 1px solid var(--line); font-size: 15px; }
[hidden] { display: none; }
`;

interface Preview { title: string; description: string; image: string }

/** Carte affichée par WhatsApp, Messages, etc. sous un lien partagé. */
function previewTags({ title, description, image }: Preview): string {
  return [["og:type", "website"], ["og:site_name", "Actio"], ["og:title", title], ["og:description", description], ["og:image", image]]
    .map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content!)}">`)
    .join("\n") + '\n<meta name="robots" content="noindex">\n';
}

/** Page complète. `body` est du HTML : y échapper toute valeur venue d'un utilisateur. */
export function page(lang: Lang, title: string, body: string, preview?: Preview): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${preview ? previewTags(preview) : ""}<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

/** Petite page centrée : confirmation, erreur, formulaire court. */
export function cardPage(lang: Lang, title: string, body: string, preview?: Preview): string {
  return page(lang, `${title} · Actio`, `<div class="card narrow" style="margin: 0 auto"><h1>${escapeHtml(title)}</h1>\n${body}</div>`, preview);
}

interface EmailContent {
  title: string;
  /** Texte simple, un paragraphe par ligne. */
  lines: string[];
  button?: { label: string; url: string };
  footer?: string;
}

/** Même contenu en texte et en HTML ; tout est échappé ici. */
export function emailBody(lang: Lang, { title, lines, button, footer }: EmailContent): { text: string; html: string } {
  const text = [title, ...lines, ...(button ? [`${button.label} : ${button.url}`] : []), ...(footer ? [footer] : [])].join("\n\n");
  const html = `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:34px 21px;background:#EFF4F3;color:#0E272B;font:16px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 21px;font-size:20px;font-weight:700;color:#A3481D">Actio</p>
<div style="background:#fff;border:1px solid #CFDCDA;border-radius:21px;padding:34px 21px">
<h1 style="margin:0 0 13px;font-size:22px;line-height:1.3">${escapeHtml(title)}</h1>
${lines.map((line) => `<p style="margin:0 0 13px">${escapeHtml(line)}</p>`).join("\n")}
${button ? `<p style="margin:21px 0 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:13px 21px;border-radius:13px;background:#E57B45;color:#1F0C00;font-weight:600;text-decoration:none">${escapeHtml(button.label)}</a></p>` : ""}
</div>
${footer ? `<p style="margin:21px 0 0;font-size:14px;color:#4C6367">${escapeHtml(footer)}</p>` : ""}
</div>
</body>
</html>`;
  return { text, html };
}
