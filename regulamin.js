// regulamin.js
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, Events } = require("discord.js");
const { upsertPanel } = require("./panelManager");
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter } = require('./componentsV2');

module.exports = (client) => {
  const CHANNEL_ID = "1531472720192082074";
  const BUTTON_ID = 'open_rules_panel';

  const RULES_TEXT = [
    '1. Korzystając z serwera akceptujesz regulamin.',
    '2. Administracja nie odpowiada za prywatne transakcje użytkowników.',
    '3. Nie wykonujemy wymian 1:1.',
    '4. Nie odpowiadamy za wysłane kody PSC / BLIK oraz błędne przelewy.',
    '5. Zakaz scamowania, chargebacków i marnowania czasu.',
    '6. Zachowuj kulturę oraz stosuj się do poleceń administracji.',
    '7. Zakaz reklam, spamu i treści nielegalnych.',
    '8. W przypadku problemów przygotuj dowody: screeny, logi lub nagranie.',
    '9. Decyzja administracji w sprawach spornych jest ostateczna.',
    '10. Regulamin może zostać zmieniony w dowolnym momencie.'
  ].join('\n');

  async function sendPanel() {
    try {
      const channel = await client.channels.fetch(CHANNEL_ID);
      if (!channel) return console.log("❌ Nie znaleziono kanału regulamin.");

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(BUTTON_ID)
          .setLabel('Kliknij, aby otworzyć regulamin')
          .setEmoji({ id: '1531782908774449323', name: 'donacja' })
          .setStyle(ButtonStyle.Secondary)
      );

      const payload = buildV2Panel({
        accentColor: 0xffd100,
        bannerUrl: getBannerUrl('rules'),
        title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ʀᴇɢᴜʟᴀᴍɪɴ'),
        description: '> <a:Arrow_White:1531783232914325656> ︲ **Bycie** na __naszym serwerze__, oznacza **automatyczną** akceptację __regulaminu__.',
        rows: [row],
        footer: panelFooter()
      });

      await upsertPanel(channel, payload, {
        panelKey: 'rules-panel-v9',
        customId: BUTTON_ID,
        componentTextIncludes: 'ғʟᴀѕʜ sʜᴏᴘ × ʀᴇɢᴜʟᴀᴍɪɴ',
        maxScan: 1500
      });

      console.log("✅ Regulamin zaktualizowany");
    } catch (err) {
      console.log("❌ Błąd regulamin.js:", err);
    }
  }

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton() || interaction.customId !== BUTTON_ID) return;

    const embed = new EmbedBuilder()
      .setColor('#ffd100')
      .setTitle('<:ogloszenia:1531782725114265641> Flash Shop × Skrócony regulamin')
      .setDescription(RULES_TEXT)
      .setFooter({ text: '© 2026 Flash Shop' });

    return interaction.reply({ embeds: [embed], flags: 64 }).catch(() => {});
  });

  if (client.isReady()) {
    sendPanel();
  } else {
    client.once(Events.ClientReady, sendPanel);
  }
};
