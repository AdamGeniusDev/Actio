// Envoie un message WhatsApp de test au numéro WHATSAPP_TEST_TO de backend/.env.
//   bun run whatsapp:test          → modèle « hello_world » fourni par Meta
//   bun run whatsapp:test alerte   → vrai modèle d'alerte, une fois validé par Meta
import { sendGarantAlert, sendTemplate } from "@/lib/whatsapp";

const to = process.env.WHATSAPP_TEST_TO;
if (!to) {
  console.error("Ajoutez WHATSAPP_TEST_TO=+33… dans backend/.env");
  process.exit(1);
}

try {
  if (process.argv[2] === "alerte") {
    await sendGarantAlert(to, { garantName: "Claire", userName: "Adam", taskTitle: "Prendre son médicament" });
  } else {
    await sendTemplate(to, "hello_world", "en_US");
  }
  console.log("✅ Message accepté par Meta. Vérifiez WhatsApp sur le téléphone du destinataire.");
} catch (error) {
  console.error(`❌ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
