import type { Lang } from "@/lib/html";

// Textes des pages publiques. Paddle et Google Play les exigent, et l'app y
// renvoie : à tenir à jour dès qu'une donnée ou un prestataire change.
export const LAST_UPDATE = { fr: "28 décembre 2026", en: "28 December 2026" };

export type PageId = "terms" | "privacy" | "refunds" | "pricing" | "delete-account";
export const PAGE_IDS: PageId[] = ["pricing", "terms", "privacy", "refunds", "delete-account"];

interface Section { title?: string; text?: string[]; list?: string[] }
interface SitePage { title: string; nav: string; dated: boolean; sections: Section[] }
interface Seller { name: string; address?: string; email: string }

export function sitePages(lang: Lang, seller: Seller): Record<PageId, SitePage> {
  const who = seller.address ? `${seller.name}, ${seller.address}` : seller.name;
  return lang === "fr" ? {
    pricing: {
      title: "Prix", nav: "Prix", dated: false,
      sections: [
        { title: "Gratuit", list: ["3 tâches en cours en même temps", "1 garant prévenu par e-mail après 15 minutes", "Une alarme à l’heure exacte, avec le son de votre choix"] },
        { title: "Actio Pro : 3,99 € par mois ou 29,99 € par an", text: ["7 jours d’essai gratuits, taxes comprises. Vous pouvez arrêter à tout moment."], list: ["Tâches et garants illimités", "Délai avant l’alerte du garant au choix", "Alarmes par lieu, à l’arrivée ou au départ", "Alarme qui sonne jusqu’à votre réponse", "Tâches créées par la voix", "Alertes par SMS et WhatsApp", "Thème sur mesure"] },
        { text: ["L’abonnement se prend dans l’app Actio. Le paiement est traité par Paddle, qui est le vendeur officiel."] },
      ],
    },
    terms: {
      title: "Conditions d’utilisation", nav: "Conditions", dated: true,
      sections: [
        { title: "Le service", text: [`Actio est une app de rappels éditée par ${who}. Elle fait sonner des alarmes et peut prévenir un proche, votre garant, quand une tâche n’est pas terminée.`, "En créant un compte, vous acceptez ces conditions. Vous devez avoir au moins 16 ans."] },
        { title: "Votre compte", text: ["Donnez une adresse e-mail valable et gardez votre mot de passe secret. Vous êtes responsable de ce qui est fait depuis votre compte."] },
        { title: "Les garants", text: ["N’ajoutez que des personnes d’accord pour être prévenues. Un garant invité par e-mail doit accepter avant de recevoir une alerte, et peut changer d’avis.", "N’utilisez pas Actio pour harceler quelqu’un ni pour envoyer de la publicité."] },
        { title: "Ce qu’Actio ne garantit pas", text: ["Une alarme ou une alerte peut être retardée ou manquée : téléphone éteint, réseau absent, autorisation refusée, économie de batterie.", "N’utilisez pas Actio comme seul rappel pour un traitement médical, une urgence ou une situation où un oubli mettrait quelqu’un en danger."] },
        { title: "Actio Pro", text: ["L’abonnement se renouvelle automatiquement chaque mois ou chaque année, au prix affiché avant le paiement, jusqu’à ce que vous l’arrêtiez.", "L’essai gratuit dure 7 jours. Si vous l’arrêtez avant la fin, rien n’est prélevé.", "Vous arrêtez l’abonnement dans l’app, dans Réglages puis Abonnement. Vous gardez Pro jusqu’à la fin de la période payée.", "Notre processus de commande est assuré par notre revendeur en ligne Paddle.com, vendeur officiel de toutes nos commandes. Paddle répond aux questions de paiement et traite les remboursements."] },
        { title: "Fin du service", text: ["Vous pouvez supprimer votre compte à tout moment. Nous pouvons fermer un compte utilisé contre ces conditions ou contre la loi.", "Si ces conditions changent de façon importante, nous vous prévenons avant."] },
        { title: "Droit applicable", text: ["Vous gardez dans tous les cas les droits que la loi de votre pays de résidence accorde aux consommateurs."] },
        { title: "Contact", text: [who, seller.email] },
      ],
    },
    privacy: {
      title: "Confidentialité", nav: "Confidentialité", dated: true,
      sections: [
        { text: [`Cette page explique quelles données Actio utilise, et pourquoi. Le responsable est ${who}. Nous ne vendons pas vos données et n’affichons pas de publicité.`] },
        { title: "Ce qui reste sur votre téléphone", text: ["Vos tâches, la liste de vos garants, votre photo, votre numéro de téléphone et vos réglages. Ils ne sont pas sauvegardés chez nous : désinstaller l’app les efface.", "Votre position sert à déclencher les alarmes par lieu. Elle est surveillée par votre téléphone, même app fermée si vous l’autorisez, et n’est pas enregistrée sur nos serveurs."] },
        { title: "Ce que nos serveurs reçoivent", list: [
          "Votre compte : nom, adresse e-mail, mot de passe chiffré, ou compte Google si vous l’utilisez pour vous connecter.",
          "Vos connexions : adresse IP et type d’appareil, pour protéger votre compte.",
          "Les alertes : le contact de votre garant, l’heure prévue et un message avec votre prénom et le titre de la tâche.",
          "Les invitations : le nom et l’adresse e-mail du garant, et sa réponse.",
          "Votre abonnement : son état et sa date de renouvellement. Nous ne voyons jamais votre carte.",
        ] },
        { title: "Ce que nous transmettons à d’autres services", list: [
          "Assistant IA : le texte ou l’enregistrement que vous lui envoyez est traité par Groq. Nous ne le gardons pas.",
          "Recherche de lieux : votre recherche et votre position approximative sont envoyées à Geoapify, Google ou Photon.",
          "Carte : elle est affichée par Google Maps.",
          "Paiement : Paddle, ou Moneroo en Afrique.",
          "Messages : Resend pour les e-mails, Termii pour les SMS et WhatsApp.",
          "Hébergement : Render pour le serveur, Neon pour la base de données.",
        ] },
        { title: "Où et combien de temps", text: ["Certains de ces services traitent les données hors de l’Union européenne, notamment aux États-Unis, où se trouve notre base de données.", "Nous gardons vos données tant que votre compte existe. Quand vous le supprimez, elles sont effacées de notre base. Les factures sont conservées par Paddle ou Moneroo selon la loi."] },
        { title: "Pourquoi nous y avons droit", text: ["Pour vous fournir le service que vous demandez (compte, alertes, abonnement), pour le protéger contre les abus, et avec votre accord pour la position, le micro et les contacts. Vous pouvez retirer cet accord dans les réglages du téléphone."] },
        { title: "Si vous êtes garant", text: ["Quelqu’un nous a donné votre contact pour vous prévenir en cas de tâche oubliée. Vous pouvez refuser avec le lien de l’invitation, ou nous écrire pour faire effacer vos données."] },
        { title: "Vos droits", text: [`Vous pouvez demander une copie de vos données, leur correction ou leur suppression en écrivant à ${seller.email}. Vous pouvez aussi déposer une réclamation auprès de l’autorité de protection des données de votre pays (la CNIL en France).`] },
      ],
    },
    refunds: {
      title: "Remboursements", nav: "Remboursements", dated: true,
      sections: [
        { title: "30 jours pour changer d’avis", text: ["Si Actio Pro ne vous convient pas, demandez un remboursement dans les 30 jours qui suivent un paiement. Vous n’avez pas à vous justifier."] },
        { title: "Comment demander", text: [`Écrivez à ${seller.email} avec l’adresse e-mail de votre compte, ou utilisez le lien présent sur votre reçu Paddle.`, "Le remboursement est fait par Paddle sur le moyen de paiement d’origine. Selon votre banque, il peut mettre quelques jours à apparaître."] },
        { title: "Pendant l’essai gratuit", text: ["Rien n’est prélevé pendant les 7 jours d’essai. Arrêtez l’abonnement avant la fin et vous ne paierez rien."] },
      ],
    },
    "delete-account": {
      title: "Supprimer votre compte", nav: "Supprimer mon compte", dated: false,
      sections: [
        { title: "Depuis l’app", text: ["Ouvrez Actio, puis Réglages, et touchez « Supprimer mon compte » en bas de l’écran."] },
        { title: "Sans l’app", text: [`Écrivez à ${seller.email} depuis l’adresse e-mail de votre compte. Nous le supprimons sous 30 jours.`] },
        { title: "Ce qui est supprimé", text: ["Votre compte, vos connexions, les alertes, les invitations envoyées à vos garants et l’état de votre abonnement. Un abonnement Paddle en cours est arrêté. Depuis l’app, vos tâches et vos garants sont aussi effacés du téléphone.", "Paddle ou Moneroo conservent les factures aussi longtemps que la loi l’exige."] },
      ],
    },
  } : {
    pricing: {
      title: "Pricing", nav: "Pricing", dated: false,
      sections: [
        { title: "Free", list: ["3 active tasks at a time", "1 guarantor alerted by email after 15 minutes", "An alarm at the exact time, with the sound you choose"] },
        { title: "Actio Pro: €3.99 per month or €29.99 per year", text: ["7-day free trial, taxes included. Cancel anytime."], list: ["Unlimited tasks and guarantors", "Your choice of delay before the guarantor is alerted", "Location alarms, when you arrive or leave", "An alarm that rings until you answer", "Tasks created by voice", "Alerts by SMS and WhatsApp", "Custom theme"] },
        { text: ["You subscribe in the Actio app. Payment is handled by Paddle, the merchant of record."] },
      ],
    },
    terms: {
      title: "Terms of service", nav: "Terms", dated: true,
      sections: [
        { title: "The service", text: [`Actio is a reminder app published by ${who}. It rings alarms and can alert someone close to you, your guarantor, when a task isn’t done.`, "By creating an account, you accept these terms. You must be at least 16."] },
        { title: "Your account", text: ["Use a valid email address and keep your password secret. You are responsible for what is done from your account."] },
        { title: "Guarantors", text: ["Only add people who agree to be alerted. A guarantor invited by email must accept before receiving any alert, and can change their mind.", "Don’t use Actio to harass anyone or to send advertising."] },
        { title: "What Actio doesn’t guarantee", text: ["An alarm or alert can be late or missed: phone off, no network, permission refused, battery saving.", "Don’t use Actio as your only reminder for medical treatment, an emergency, or any situation where forgetting would put someone in danger."] },
        { title: "Actio Pro", text: ["The subscription renews automatically every month or year, at the price shown before payment, until you cancel it.", "The free trial lasts 7 days. If you cancel before it ends, you are not charged.", "You cancel in the app, under Settings, then Subscription. You keep Pro until the end of the period you paid for.", "Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns."] },
        { title: "Ending the service", text: ["You can delete your account at any time. We can close an account used against these terms or the law.", "If these terms change in an important way, we tell you beforehand."] },
        { title: "Applicable law", text: ["In every case, you keep the rights that the law of your country of residence gives consumers."] },
        { title: "Contact", text: [who, seller.email] },
      ],
    },
    privacy: {
      title: "Privacy policy", nav: "Privacy", dated: true,
      sections: [
        { text: [`This page explains what data Actio uses, and why. The controller is ${who}. We don’t sell your data and we don’t show ads.`] },
        { title: "What stays on your phone", text: ["Your tasks, your list of guarantors, your photo, your phone number and your settings. We don’t back them up: uninstalling the app erases them.", "Your location triggers location alarms. Your phone monitors it, even with the app closed if you allow it, and it isn’t stored on our servers."] },
        { title: "What our servers receive", list: [
          "Your account: name, email address, hashed password, or Google account if you sign in with it.",
          "Your sign-ins: IP address and device type, to protect your account.",
          "Alerts: your guarantor’s contact, the scheduled time, and a message with your first name and the task title.",
          "Invitations: the guarantor’s name and email address, and their answer.",
          "Your subscription: its status and renewal date. We never see your card.",
        ] },
        { title: "What we pass on to other services", list: [
          "AI assistant: the text or recording you send is processed by Groq. We don’t keep it.",
          "Place search: your search and approximate location are sent to Geoapify, Google or Photon.",
          "Map: displayed by Google Maps.",
          "Payment: Paddle, or Moneroo in Africa.",
          "Messages: Resend for email, Termii for SMS and WhatsApp.",
          "Hosting: Render for the server, Neon for the database.",
        ] },
        { title: "Where, and for how long", text: ["Some of these services process data outside the European Union, notably in the United States, where our database is located.", "We keep your data as long as your account exists. When you delete it, the data is erased from our database. Paddle or Moneroo keep invoices as the law requires."] },
        { title: "Our legal basis", text: ["To provide the service you ask for (account, alerts, subscription), to protect it from abuse, and with your consent for location, microphone and contacts. You can withdraw that consent in your phone’s settings."] },
        { title: "If you are a guarantor", text: ["Someone gave us your contact so you can be told about a missed task. You can decline with the link in the invitation, or write to us to have your data erased."] },
        { title: "Your rights", text: [`You can ask for a copy of your data, a correction or its deletion by writing to ${seller.email}. You can also complain to the data protection authority of your country.`] },
      ],
    },
    refunds: {
      title: "Refund policy", nav: "Refunds", dated: true,
      sections: [
        { title: "30 days to change your mind", text: ["If Actio Pro isn’t right for you, ask for a refund within 30 days of a payment. You don’t have to give a reason."] },
        { title: "How to ask", text: [`Write to ${seller.email} with your account’s email address, or use the link on your Paddle receipt.`, "Paddle refunds the original payment method. Depending on your bank, it can take a few days to appear."] },
        { title: "During the free trial", text: ["You aren’t charged during the 7-day trial. Cancel before it ends and you pay nothing."] },
      ],
    },
    "delete-account": {
      title: "Delete your account", nav: "Delete my account", dated: false,
      sections: [
        { title: "From the app", text: ["Open Actio, go to Settings, and tap “Delete my account” at the bottom of the screen."] },
        { title: "Without the app", text: [`Write to ${seller.email} from your account’s email address. We delete it within 30 days.`] },
        { title: "What is deleted", text: ["Your account, your sign-ins, alerts, invitations sent to your guarantors and your subscription status. An active Paddle subscription is cancelled. From the app, your tasks and guarantors are also erased from the phone.", "Paddle or Moneroo keep invoices for as long as the law requires."] },
      ],
    },
  };
}
