// garantContact change de sens selon le canal : téléphone (sms/whatsapp),
// email, ou Expo push token (push).

import env from "@/lib/env";
import { emailBody } from "@/lib/html";
import sendEmail from "@/lib/send-email";
import { sendSmsViaTermii } from "@/lib/termii";
import { sendGarantAlert } from "@/lib/whatsapp";

async function sendPush(expoPushToken: string, message: string): Promise<void> {
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      to: expoPushToken,
      title: "Actio — Alerte Garant",
      body: message,
      sound: "default",
      priority: "high",
    }),
  });

  if (!response.ok) {
    throw new Error(`Expo Push a refusé l'envoi (${response.status})`);
  }
  const body = await response.json() as { data?: { status?: string; message?: string } };
  if (body.data?.status === "error") {
    throw new Error(`Expo Push: ${body.data.message}`);
  }
}

async function sendSms(phone: string, message: string): Promise<void> {
  await sendSmsViaTermii(phone, message);
}

async function sendEmailAlert(email: string, message: string, token?: string): Promise<void> {
  const { text, html } = emailBody("fr", {
    title: "Alerte de votre proche",
    lines: [message],
    footer: token && `Pour ne plus recevoir ces alertes : ${env.PUBLIC_BASE_URL}/api/garants/consent?token=${token}`,
  });
  await sendEmail(email, "Actio : une tâche n’est pas terminée", text, html);
}

export async function sendNotificationViaChannel(
  channel: "sms" | "whatsapp" | "email" | "push",
  contact: string,
  message: string,
  names?: { garantName: string; userName: string; token?: string },
  alertId?: string,
): Promise<void> {
  switch (channel) {
    case "push":
      return sendPush(contact, message);
    case "email":
      return sendEmailAlert(contact, message, names?.token);
    case "sms":
      return sendSms(contact, message);
    case "whatsapp":
      // Le texte vient du modèle validé par Meta : `message` est ici le seul titre de la tâche.
      if (!names) throw new Error("WhatsApp: invitation du garant introuvable");
      await sendGarantAlert(contact, { ...names, taskTitle: message }, alertId);
      return;
  }
}
