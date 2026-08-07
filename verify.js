const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events
} = require('discord.js');
const { upsertPanel } = require('./panelManager');
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter } = require('./componentsV2');
const { EMOJI, componentEmoji } = require('./emojis');

module.exports = client => {
  const VERIFY_CHANNEL_ID = '1531472720603254796';
  const VERIFY_URL = 'https://vaultcord.win/shopflash';

  function panelPayload() {
    const verifyButton = new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setURL(VERIFY_URL)
      .setLabel('Zweryfikuj się')
      .setEmoji(componentEmoji('serverBoost'));

    return buildV2Panel({
      accentColor: 0xffd100,
      bannerUrl: getBannerUrl('verify'),
      title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ᴡᴇʀʏғɪᴋᴀᴄᴊᴀ'),
      description: [
        `> ${EMOJI.star} **︲ Aby uzyskać dostęp do serwera**, musisz się zweryfikować.`,
        '',
        `> ${EMOJI.arrowRightAnimated} **︲ Kliknij przycisk poniżej** i dokończ weryfikację przez **VaultCord**.`
      ].join('\n'),
      rows: [new ActionRowBuilder().addComponents(verifyButton)],
      footer: panelFooter()
    });
  }

  async function sendPanel() {
    const channel = await client.channels.fetch(VERIFY_CHANNEL_ID).catch(() => null);

    if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
      console.error(`❌ Kanał weryfikacji ${VERIFY_CHANNEL_ID} jest niedostępny.`);
      return;
    }

    await upsertPanel(channel, panelPayload(), {
      panelKey: 'vaultcord-verification',
      componentTextIncludes: 'ғʟᴀѕʜ sʜᴏᴘ × ᴡᴇʀʏғɪᴋᴀᴄᴊᴀ'
    });

    console.log('✅ Panel weryfikacji VaultCord zaktualizowany.');
  }

  client.once(Events.ClientReady, sendPanel);
};
