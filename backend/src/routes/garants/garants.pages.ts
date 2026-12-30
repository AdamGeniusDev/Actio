import { normalizePhone } from "@/lib/whatsapp";
import { cardPage, emailBody, escapeHtml, type Lang } from "@/lib/html";

const TEXTS = {
  fr: {
    subject: (user: string) => `${user} vous invite comme garant sur Actio`,
    emailTitle: (garant: string) => `Bonjour ${garant}`,
    emailLines: (user: string) => [
      `${user} vous a choisi comme garant sur Actio, une app de rappels.`,
      `Si vous acceptez, vous recevrez un message quand ${user} ne termine pas une tâche importante à temps.`,
    ],
    emailButton: "Répondre à l’invitation",
    emailFooter: "Cette invitation expire dans 7 jours. Sans réponse de votre part, vous ne recevrez rien.",
    question: (user: string) => `${user} vous demande d’être garant`,
    explain: (user: string) => `Vous recevrez un message quand ${user} ne termine pas une tâche importante à temps.`,
    accept: "Accepter",
    decline: "Refuser",
    accepted: "Invitation acceptée",
    acceptedText: (user: string) => `Vous serez prévenu si ${user} manque une tâche importante. Vous pouvez changer d’avis avec ce même lien.`,
    saveContact: "Enregistrer Actio dans mes contacts",
    saveContactText: "Vous verrez ainsi « Actio » au lieu d’un numéro inconnu.",
    acceptWhatsapp: "Accepter sur WhatsApp",
    whatsappText: "WhatsApp s’ouvrira avec un message déjà écrit. Envoyez-le sans le modifier : il confirme que ce numéro est bien le vôtre.",
    whatsappMessage: (user: string, code: string) => `J’accepte de recevoir les alertes de ${user} sur Actio. Code : ${code}`,
    declined: "Invitation refusée",
    declinedText: (user: string) => `Vous ne recevrez aucun message concernant ${user}.`,
    invalid: "Lien invalide",
    unknown: "Ce lien n’existe pas, ou une invitation plus récente l’a remplacé.",
    expired: "Cette invitation a expiré. Demandez à la personne de vous en envoyer une nouvelle.",
  },
  en: {
    subject: (user: string) => `${user} invited you to be their guarantor on Actio`,
    emailTitle: (garant: string) => `Hello ${garant}`,
    emailLines: (user: string) => [
      `${user} chose you as a guarantor on Actio, a reminder app.`,
      `If you accept, you’ll get a message when ${user} doesn’t finish an important task on time.`,
    ],
    emailButton: "Reply to the invitation",
    emailFooter: "This invitation expires in 7 days. If you don’t reply, you won’t receive anything.",
    question: (user: string) => `Become a guarantor for ${user}?`,
    explain: (user: string) => `You’ll get a message when ${user} doesn’t finish an important task on time.`,
    accept: "Accept",
    decline: "Decline",
    accepted: "Invitation accepted",
    acceptedText: (user: string) => `You’ll be told if ${user} misses an important task. You can change your mind with this same link.`,
    saveContact: "Save Actio to my contacts",
    saveContactText: "You’ll then see “Actio” instead of an unknown number.",
    acceptWhatsapp: "Accept on WhatsApp",
    whatsappText: "WhatsApp will open with a message ready to send. Send it unchanged: it confirms this number is yours.",
    whatsappMessage: (user: string, code: string) => `I agree to receive ${user}’s alerts from Actio. Code: ${code}`,
    declined: "Invitation declined",
    declinedText: (user: string) => `You won’t receive any message from ${user}.`,
    invalid: "Invalid link",
    unknown: "This link doesn’t exist, or a newer invitation has replaced it.",
    expired: "This invitation has expired. Ask the person to send you a new one.",
  },
};

export function inviteEmail(lang: Lang, userName: string, garantName: string, url: string) {
  const t = TEXTS[lang];
  return {
    subject: t.subject(userName),
    ...emailBody(lang, {
      title: t.emailTitle(garantName),
      lines: t.emailLines(userName),
      button: { label: t.emailButton, url },
      footer: t.emailFooter,
    }),
  };
}

/** Les réponses passent par un bouton : ouvrir le lien (ou l'analyser, comme le font les antivirus) ne répond pas à la place du garant. */
export function choicePage(lang: Lang, userName: string, token: string): string {
  const t = TEXTS[lang];
  const query = new URLSearchParams({ token, lang });
  return cardPage(lang, t.question(userName), `<p>${escapeHtml(t.explain(userName))}</p>
<div class="actions">
<form method="post" action="/api/garants/consent/accept?${escapeHtml(query.toString())}"><button>${t.accept}</button></form>
<form method="post" action="/api/garants/consent/decline?${escapeHtml(query.toString())}"><button class="secondary">${t.decline}</button></form>
</div>`);
}

/** Début du jeton : relie le message reçu à la bonne invitation. La preuve, c'est le numéro qui l'envoie. */
export function inviteCode(token: string): string {
  return token.slice(0, 8).toUpperCase();
}

export function whatsappChoicePage(lang: Lang, userName: string, token: string, actioNumber: string): string {
  const t = TEXTS[lang];
  const query = new URLSearchParams({ token, lang });
  const message = encodeURIComponent(t.whatsappMessage(userName, inviteCode(token)));
  return cardPage(lang, t.question(userName), `<p>${escapeHtml(t.explain(userName))}</p>
<p>${t.whatsappText}</p>
<div class="actions">
<a class="button" href="https://wa.me/${normalizePhone(actioNumber).slice(1)}?text=${message}">${t.acceptWhatsapp}</a>
<form method="post" action="/api/garants/consent/decline?${escapeHtml(query.toString())}"><button class="secondary">${t.decline}</button></form>
</div>
<p class="muted"><a href="/api/garants/actio.vcf">${t.saveContact}</a>. ${t.saveContactText}</p>`);
}

export function answeredPage(lang: Lang, accepted: boolean, userName: string): string {
  const t = TEXTS[lang];
  return cardPage(lang, accepted ? t.accepted : t.declined, `<p>${escapeHtml((accepted ? t.acceptedText : t.declinedText)(userName))}</p>`);
}

export function invalidPage(lang: Lang, reason: "unknown" | "expired"): string {
  const t = TEXTS[lang];
  return cardPage(lang, t.invalid, `<p>${t[reason]}</p>`);
}
