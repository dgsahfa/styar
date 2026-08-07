const { EmbedBuilder, Events } = require("discord.js");
const { upsertPanel } = require("./panelManager");
const { EMOJI } = require("./emojis");

module.exports = (client) => {

  // =========================
  // CONFIG
  // =========================
  const CHANNEL_ID = "1531472720603254803"; // kanał rep
  const TARGET_ROLE_ID = "1531472719504478225";

  const LEGIT_CHANNEL_ID = "1531472721064624168";
  const OPINIE_CHANNEL_ID = "1531472721064624169";

  let panelMessage = null;

  // =========================
  // PANEL
  // =========================
  async function sendPanel(channel) {
    const embed = new EmbedBuilder()
      .setColor('#ffd100')
      .setTitle(`${EMOJI.legit} Flash Shop × LEGIT CHECK`)
      .setDescription(
`<:boost:1531783014101684358> Dziękujemy za wybranie **Flash Shop**!

<:LIST:1531782725114265641> Twój legit check jest dla nas bardzo ważny i pomaga budować zaufanie.

<a:Arrow_White:1531783232914325656> **WZÓR LEGIT CHECKA**
\`\`\`md
+rep @seller Purchased [co] [kwota]PLN [metoda]
\`\`\`

<a:Arrow_White:1531783232914325656> **PRZYKŁAD**
\`\`\`md
+rep @jarek.svx Purchased Konto Stake 40PLN [BLIK]
\`\`\`

<:PIN:1531782665550958692> Po wystawieniu legit checka ticket zostanie automatycznie zamknięty.

© 2026 Flash Shop`
      )
      .setFooter({ text: "Flash Shop" });

    panelMessage = await upsertPanel(channel, { embeds: [embed] }, {
      embedTitleIncludes: "LEGIT CHECK"
    });
  }

  // =========================
  // READY
  // =========================
  client.once(Events.ClientReady, async () => {
    try {
      const channel = await client.channels.fetch(CHANNEL_ID);
      if (!channel) return console.log("❌ Nie znaleziono kanału rep");

      await sendPanel(channel);

      console.log("✅ Rep panel uruchomiony");

    } catch (err) {
      console.log("❌ Rep Ready error:", err);
    }
  });

  // =========================
  // NOWE WIADOMOŚCI
  // =========================
  client.on(Events.MessageCreate, async (message) => {
    try {
      if (message.channel.id !== CHANNEL_ID) return;
      if (message.author.bot) return;

      // NIE usuwamy wiadomości usera
      await sendPanel(message.channel);

    } catch (err) {
      console.log("❌ Rep Message error:", err);
    }
  });

  // Ping po nadaniu roli Klient jest obsługiwany w tickets.js przy wysyłaniu wiadomości LC,
  // żeby na kanale legit-check nie pojawiały się dwa pingi.

};
