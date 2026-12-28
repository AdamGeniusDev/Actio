import { createRouter } from "@/lib/create-app";
import env from "@/lib/env";
import { cardPage, escapeHtml, page, pageLanguage, type Lang } from "@/lib/html";
import { LAST_UPDATE, PAGE_IDS, sitePages } from "./site.content";

// Site public d'Actio : présentation, pages légales, et les deux pages où
// mènent les e-mails de compte.
const seller = {
  name: env.LEGAL_NAME ?? "Actio",
  address: env.LEGAL_ADDRESS,
  email: env.SUPPORT_EMAIL,
};

const TEXTS = {
  fr: {
    tagline: "Une alarme pour vos tâches, et un proche prévenu si vous oubliez.",
    intro: "Actio fait sonner vos tâches à l’heure ou au lieu de votre choix. Si vous n’avez pas confirmé à temps, votre garant reçoit un message.",
    updated: "Mise à jour le",
    other: "English",
    verified: "Adresse confirmée", verifiedText: "Vous pouvez retourner dans Actio et vous connecter.",
    notVerified: "Lien expiré", notVerifiedText: "Connectez-vous dans Actio avec votre e-mail et votre mot de passe : nous vous enverrons un nouveau lien.",
    resetTitle: "Nouveau mot de passe",
    reset: { password: "Nouveau mot de passe", confirm: "Confirmer le mot de passe", rule: "8 caractères minimum, avec une majuscule et un chiffre.", submit: "Enregistrer", weak: "Il faut au moins 8 caractères, une majuscule et un chiffre.", mismatch: "Les deux mots de passe sont différents.", invalid: "Ce lien a expiré ou a déjà servi. Demandez-en un nouveau dans Actio, avec « Mot de passe oublié ».", failed: "L’enregistrement a échoué. Vérifiez votre connexion, puis réessayez.", done: "Votre mot de passe est changé. Vous pouvez vous connecter dans Actio." },
  },
  en: {
    tagline: "An alarm for your tasks, and someone alerted if you forget.",
    intro: "Actio rings for your tasks at the time or place you choose. If you haven’t confirmed in time, your guarantor gets a message.",
    updated: "Updated on",
    other: "Français",
    verified: "Address confirmed", verifiedText: "You can go back to Actio and sign in.",
    notVerified: "Link expired", notVerifiedText: "Sign in to Actio with your email and password: we’ll send you a new link.",
    resetTitle: "New password",
    reset: { password: "New password", confirm: "Confirm password", rule: "At least 8 characters, with a capital letter and a number.", submit: "Save", weak: "Use at least 8 characters, a capital letter and a number.", mismatch: "The two passwords don’t match.", invalid: "This link has expired or was already used. Ask for a new one in Actio, with “Forgot your password?”.", failed: "Your password wasn’t saved. Check your connection and try again.", done: "Your password is changed. You can sign in to Actio." },
  },
};

function navigation(lang: Lang, path: string): string {
  const pages = sitePages(lang, seller);
  const links = PAGE_IDS.map((id) => `<a href="/${id}?lang=${lang}">${pages[id].nav}</a>`);
  return `<nav><a href="/?lang=${lang}">Actio</a>${links.join("")}<a href="mailto:${escapeHtml(seller.email)}">Contact</a><a href="${path}?lang=${lang === "fr" ? "en" : "fr"}">${TEXTS[lang].other}</a></nav>`;
}

const siteRouter = createRouter();

siteRouter.get("/", (c) => {
  const lang = pageLanguage(c);
  const t = TEXTS[lang];
  const pricing = sitePages(lang, seller).pricing;
  return c.html(page(lang, "Actio", `<h1>Actio</h1><p style="font-size: 20px">${t.tagline}</p><p class="muted">${t.intro}</p>
${renderSections(pricing.sections)}
${navigation(lang, "/")}`));
});

for (const id of PAGE_IDS) {
  siteRouter.get(`/${id}`, (c) => {
    const lang = pageLanguage(c);
    const content = sitePages(lang, seller)[id];
    const date = content.dated ? `<p class="muted">${TEXTS[lang].updated} ${LAST_UPDATE[lang]}</p>` : "";
    return c.html(page(lang, `${content.title} · Actio`, `<h1>${content.title}</h1>${date}${renderSections(content.sections)}${navigation(lang, `/${id}`)}`));
  });
}

function renderSections(sections: { title?: string; text?: string[]; list?: string[] }[]): string {
  return sections.map(({ title, text = [], list }) => [
    title ? `<h2>${escapeHtml(title)}</h2>` : "",
    ...text.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    list ? `<ul>${list.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>` : "",
  ].join("")).join("\n");
}

siteRouter.get("/email-verified", (c) => {
  const lang = pageLanguage(c);
  const t = TEXTS[lang];
  return c.html(c.req.query("error")
    ? cardPage(lang, t.notVerified, `<p>${t.notVerifiedText}</p>`)
    : cardPage(lang, t.verified, `<p>${t.verifiedText}</p>`));
});

// Le jeton est après le # (cf. lib/auth.ts). Mêmes règles que l'inscription dans l'app.
siteRouter.get("/reset-password", (c) => {
  const lang = pageLanguage(c);
  const t = TEXTS[lang].reset;
  return c.html(cardPage(lang, TEXTS[lang].resetTitle, `<p id="message" role="status">${t.rule}</p>
<form id="form">
<label for="password">${t.password}</label><input id="password" type="password" autocomplete="new-password" required>
<label for="confirm">${t.confirm}</label><input id="confirm" type="password" autocomplete="new-password" required>
<div class="actions"><button id="submit">${t.submit}</button></div>
</form>
<script>
const text = ${JSON.stringify(t).replace(/</g, "\\u003c")};
const $ = (id) => document.getElementById(id);
const token = new URLSearchParams(location.hash.slice(1)).get("token");
function show(label, isError) { $("message").textContent = label; $("message").className = isError ? "error" : ""; }
if (!token) { $("form").hidden = true; show(text.invalid, true); }
$("form").onsubmit = async (event) => {
  event.preventDefault();
  const newPassword = $("password").value;
  if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) return show(text.weak, true);
  if (newPassword !== $("confirm").value) return show(text.mismatch, true);
  $("submit").disabled = true;
  try {
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newPassword, token }),
    });
    if (response.ok) { $("form").hidden = true; show(text.done, false); }
    else show(response.status === 400 ? text.invalid : text.failed, true);
  } catch { show(text.failed, true); }
  $("submit").disabled = false;
};
</script>`));
});

export default siteRouter;
