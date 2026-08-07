const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events
} = require('discord.js');
const { buildV2Panel, panelTitle, panelFooter, SERVER_EMOJI } = require('./componentsV2');
const { EMOJI, componentEmoji } = require('./emojis');

module.exports = client => {
  const CHANNEL_ID = '1531472720603254800';
  const BLUE = 0xffd100;

  function cleanSuggestion(content) {
    return String(content || '')
      .replace(/```/g, 'ˋˋˋ')
      .trim()
      .slice(0, 2500);
  }

  function proposalPayload(message) {
    const createdAt = Math.floor((message.createdTimestamp || Date.now()) / 1000);
    const suggestion = cleanSuggestion(message.content);

    const discussionButton = new ButtonBuilder()
      .setCustomId(`proposal_info_${message.id}`)
      .setLabel('Oceń propozycję reakcją poniżej')
      .setEmoji(componentEmoji('chat'))
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true);

    return buildV2Panel({
      accentColor: BLUE,
      title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ᴘʀᴏᴘᴏᴢʏᴄᴊᴀ', SERVER_EMOJI.star),
      description: [
        `> ${EMOJI.user} **︲ Autor propozycji:** ${message.author}`,
        `> ${EMOJI.calendar} **︲ Dodano:** <t:${createdAt}:F>`,
        '',
        `> ${EMOJI.paint} **︲ Treść propozycji:**`,
        '```md',
        suggestion || 'Brak treści.',
        '```',
        '',
        `> ${EMOJI.yesAnimated} **︲ Popierasz propozycję?** Zostaw reakcję poniżej.`,
        `> ${EMOJI.chat} **︲ Dyskusja** znajduje się w automatycznie utworzonym wątku.`
      ].join('\n'),
      rows: [new ActionRowBuilder().addComponents(discussionButton)],
      footer: panelFooter()
    });
  }

  client.on(Events.MessageCreate, async message => {
    try {
      if (message.author.bot) return;
      if (message.channel.id !== CHANNEL_ID) return;
      if (!String(message.content || '').trim()) return;

      const payload = proposalPayload(message);
      const authorName = message.author.username;

      await message.delete().catch(() => {});

      const sent = await message.channel.send(payload);

      await sent.react('1531787118479802539').catch(() => {});
      await sent.react('1531787149177786379').catch(() => {});

      await sent.startThread({
        name: `Dyskusja • ${authorName}`.slice(0, 100),
        autoArchiveDuration: 1440,
        reason: `Dyskusja nad propozycją użytkownika ${authorName}`
      }).catch(error => {
        console.error('❌ PROPOZYCJE THREAD:', error?.message || error);
      });
    } catch (error) {
      console.error('❌ PROPOZYCJE:', error?.stack || error);
    }
  });
};
