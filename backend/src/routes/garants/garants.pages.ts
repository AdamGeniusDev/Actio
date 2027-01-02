import env from "@/lib/env";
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
    confirmText: (email: string) => `Pour accepter, confirmez depuis votre boîte e-mail (${email}). Vous seul pouvez ainsi donner votre accord.`,
    confirmSend: "Recevoir l’e-mail de confirmation",
    confirmSent: "Regardez vos e-mails",
    confirmSentText: (email: string) => `Nous avons écrit à ${email}. Ouvrez l’e-mail et appuyez sur « Répondre à l’invitation ». S’il n’arrive pas, vérifiez les indésirables.`,
    confirmFailed: "E-mail non envoyé",
    confirmFailedText: "Nous n’avons pas pu envoyer l’e-mail. Rouvrez le lien de l’invitation un peu plus tard pour réessayer.",
    acceptWhatsapp: "Accepter sur WhatsApp",
    whatsappText: "WhatsApp s’ouvrira avec un message déjà écrit. Envoyez-le sans le modifier : il confirme que ce numéro est bien le vôtre.",
    whatsappMessage: (user: string, code: string) => `J’accepte de recevoir les alertes de ${user} sur Actio. Code : ${code}`,
    declined: "Invitation refusée",
    declinedText: (user: string) => `Vous ne recevrez aucun message concernant ${user}.`,
    invalid: "Lien invalide",
    tooMany: "Nous avons déjà envoyé plusieurs e-mails. Vérifiez vos indésirables, ou réessayez dans une heure.",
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
    confirmText: (email: string) => `To accept, confirm from your inbox (${email}). That way, only you can agree.`,
    confirmSend: "Get the confirmation email",
    confirmSent: "Check your email",
    confirmSentText: (email: string) => `We wrote to ${email}. Open the email and tap “Reply to the invitation”. If you can’t find it, check your spam folder.`,
    confirmFailed: "Email not sent",
    confirmFailedText: "We couldn’t send the email. Open the invitation link again a little later to retry.",
    acceptWhatsapp: "Accept on WhatsApp",
    whatsappText: "WhatsApp will open with a message ready to send. Send it unchanged: it confirms this number is yours.",
    whatsappMessage: (user: string, code: string) => `I agree to receive ${user}’s alerts from Actio. Code: ${code}`,
    declined: "Invitation declined",
    declinedText: (user: string) => `You won’t receive any message from ${user}.`,
    invalid: "Invalid link",
    tooMany: "We’ve already sent several emails. Check your spam folder, or try again in an hour.",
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
export function choicePage(lang: Lang, userName: string, token: string, proof: string): string {
  const t = TEXTS[lang];
  const query = new URLSearchParams({ token, lang, k: proof });
  return cardPage(lang, t.question(userName), `<p>${escapeHtml(t.explain(userName))}</p>
<div class="actions">
<form method="post" action="/api/garants/consent/accept?${escapeHtml(query.toString())}"><button>${t.accept}</button></form>
<form method="post" action="/api/garants/consent/decline?${escapeHtml(query.toString())}"><button class="secondary">${t.decline}</button></form>
</div>`, invitePreview(lang, userName));
}

function invitePreview(lang: Lang, userName: string) {
  const t = TEXTS[lang];
  return { title: t.subject(userName), description: t.explain(userName), image: `${env.PUBLIC_BASE_URL}/g/logo.png` };
}

/** « awa.k@exemple.com » devient « a•••@exemple.com » : le garant reconnaît sa boîte, un autre lecteur n'apprend rien. */
function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return `${email.slice(0, 1)}•••${email.slice(at)}`;
}

/** Page du lien partagé : l'utilisateur l'a aussi, donc elle ne permet pas d'accepter. */
export function confirmByEmailPage(lang: Lang, userName: string, token: string, email: string): string {
  const t = TEXTS[lang];
  const query = escapeHtml(new URLSearchParams({ token, lang }).toString());
  return cardPage(lang, t.question(userName), `<p>${escapeHtml(t.explain(userName))}</p>
<p>${escapeHtml(t.confirmText(maskEmail(email)))}</p>
<div class="actions">
<form method="post" action="/api/garants/consent/send?${query}"><button>${t.confirmSend}</button></form>
<form method="post" action="/api/garants/consent/decline?${query}"><button class="secondary">${t.decline}</button></form>
</div>`, invitePreview(lang, userName));
}

export function confirmEmailResultPage(lang: Lang, sent: boolean, email: string): string {
  const t = TEXTS[lang];
  return cardPage(lang, sent ? t.confirmSent : t.confirmFailed, `<p>${escapeHtml(sent ? t.confirmSentText(maskEmail(email)) : t.confirmFailedText)}</p>`);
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
<p class="muted"><a href="/api/garants/actio.vcf">${t.saveContact}</a>. ${t.saveContactText}</p>`, invitePreview(lang, userName));
}

export function answeredPage(lang: Lang, accepted: boolean, userName: string): string {
  const t = TEXTS[lang];
  return cardPage(lang, accepted ? t.accepted : t.declined, `<p>${escapeHtml((accepted ? t.acceptedText : t.declinedText)(userName))}</p>`);
}

export function tooManyEmailsPage(lang: Lang): string {
  const t = TEXTS[lang];
  return cardPage(lang, t.confirmFailed, `<p>${t.tooMany}</p>`);
}

export function invalidPage(lang: Lang, reason: "unknown" | "expired"): string {
  const t = TEXTS[lang];
  return cardPage(lang, t.invalid, `<p>${t[reason]}</p>`);
}
