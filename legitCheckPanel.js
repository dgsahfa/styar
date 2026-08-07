const {
  Events,
  EmbedBuilder,
  PermissionFlagsBits
} = require('discord.js');
const { EMOJI: FS_EMOJI } = require('./emojis');

module.exports = (client) => {
  const CHANNEL_ID = '1531472720603254803';
  const PANEL_MARKER = 'FLASHSHOP_LEGIT_CHECK_PANEL_V3';
  let operation = Promise.resolve();

  const EMOJI = {
    nitro: '<:boost:1531783014101684358>',
    list: '<:LIST:1531782725114265641>',
    arrow: '<a:Arrow_White:1531783232914325656>',
    pin: '<:PIN:1531782665550958692>'
  };

  function createEmbed() {
    return new EmbedBuilder()
      .setColor('#ffd100')
      .setTitle(`${FS_EMOJI.legit} Flash Shop × LEGIT CHECK`)
      .setDescription([
        `${EMOJI.nitro} Dziękujemy za wybranie **Flash Shop!**`,
        '',
        `${EMOJI.list} Twój legit check jest dla nas bardzo ważny i pomaga budować zaufanie.`,
        '',
        `${EMOJI.arrow} **WZÓR LEGIT CHECKA**`,
        '```',
        '+rep @seller Purchased [co] [kwota]PLN [metoda]',
        '```',
        '',
        `${EMOJI.arrow} **PRZYKŁAD**`,
        '```',
        '+rep @jarek.svx Purchased Konto Stake 40PLN [BLIK]',
        '```',
        '',
        `${EMOJI.pin} Po wystawieniu legit checka ticket zostanie automatycznie zamknięty.`
      ].join('\n'))
      .setFooter({ text: `© 2026 Flash Shop • ${PANEL_MARKER}` });
  }

  function isLegitPanel(message) {
    if (message.author?.id !== client.user?.id) return false;
    return message.embeds?.some((embed) => {
      const title = String(embed.title || '');
      const description = String(embed.description || '');
      const footer = String(embed.footer?.text || '');
      return title.includes('LEGIT CHECK') && (
        footer.includes('FLASHSHOP_LEGIT_CHECK_PANEL') ||
        description.includes('WZÓR LEGIT CHECKA') ||
        description.includes('WZÓR LEGIT CHECK')
      );
    });
  }

  async function getChannel() {
    const channel = await client.channels.fetch(CHANNEL_ID, { force: true });
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
      throw new Error(`Kanał ${CHANNEL_ID} nie jest kanałem tekstowym.`);
    }

    const me = channel.guild?.members?.me;
    const perms = me ? channel.permissionsFor(me) : null;
    const required = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.ManageMessages
    ];
    const missing = perms ? required.filter((perm) => !perms.has(perm)) : [];
    if (missing.length) {
      console.warn('⚠️ LEGIT PANEL: bot nie ma wszystkich zalecanych uprawnień (View/Send/Embed/History/ManageMessages).');
    }
    return channel;
  }

  async function replacePanel(reason) {
    const channel = await getChannel();

    // Najpierw wysyłamy nową kopię, żeby panel zawsze pozostał na kanale.
    const sent = await channel.send({ embeds: [createEmbed()] });

    // Następnie usuwamy wszystkie starsze kopie. Pobieramy kilka stron,
    // aby znaleźć panel nawet wtedy, gdy po nim pojawiło się dużo wiadomości.
    let before;
    let scanned = 0;
    let removed = 0;
    while (scanned < 500) {
      const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
      if (!batch.size) break;
      scanned += batch.size;

      for (const message of batch.values()) {
        if (message.id === sent.id) continue;
        if (!isLegitPanel(message)) continue;
        await message.delete().then(() => { removed += 1; }).catch((error) => {
          console.error(`❌ LEGIT PANEL: nie udało się usunąć starego panelu ${message.id}:`, error?.message || error);
        });
      }

      before = batch.last()?.id;
      if (batch.size < 100) break;
    }

    console.log(`✅ LEGIT PANEL: wysłano nowy (${reason}), usunięto starych: ${removed}. ID: ${sent.id}`);
  }

  function enqueueReplace(reason) {
    operation = operation
      .then(() => replacePanel(reason))
      .catch((error) => console.error('❌ LEGIT PANEL ERROR:', error?.stack || error));
    return operation;
  }

  client.once(Events.ClientReady, () => {
    enqueueReplace('start bota');
  });

  client.on(Events.MessageCreate, (message) => {
    if (message.channelId !== CHANNEL_ID) return;
    const content = String(message.content || '').trim();
    if (!/^\+rep(?:\s|$)/i.test(content)) return;

    // Każda wiadomość +rep (także od bota lub webhooka) odświeża panel.
    enqueueReplace(`po +rep ${message.id}`);
  });
};
