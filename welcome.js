const {
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter } = require('./componentsV2');

module.exports = client => {
  const WELCOME_CHANNEL_ID = '1531472720192082079';

  const EMOJI = {
    wave: '<:user:1531782458725498981>',
    ticket: '<:chat:1531782938461470880>',
    legit: '<:legit:1531782808354160861>',
    calc: '<a:pieniadze:1531783276513988658>',
    exchange: '<:strzalka:1531782511158362174>',
    users: '<:ludzie:1531782790209863710>',
    green: '<a:tak_animowane:1531787118479802539>',
    pin: '<:pinezka:1531782665550958692>',
    lock: '<:legit:1531782808354160861>',
    fire: '<:ogien:1531782741064941588>',
    star: '<:gwiazdka:1531782993692070010>'
  };

  client.on(Events.GuildMemberAdd, async member => {
    try {
      const channel = await client.channels.fetch(WELCOME_CHANNEL_ID);
      if (!channel?.isTextBased?.()) {
        return console.log('❌ Nie znaleziono kanału lobby');
      }

      const ping = await channel.send({ content: `${member}` }).catch(() => null);
      if (ping) await ping.delete().catch(() => {});

      const memberCount = member.guild.memberCount;
      const countRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('welcome_member_count_disabled')
          .setLabel(`Jesteś ${memberCount} osobą na serwerze`)
          .setEmoji({ id: '1531782790209863710', name: 'ludzie' })
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      );

      const payload = buildV2Panel({
        accentColor: 0xffd100,
        bannerUrl: getBannerUrl('lobby'),
        title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ɴᴏᴡᴀ ᴏѕᴏʙᴀ'),
        description: [
          `> ${EMOJI.wave} ︲ **Hejka ${member}**! Miło **Cię** u __nas widzieć__!`,
          `> ${EMOJI.green} **︲ Jest** nam __mega mega__ miło, że **wpadłeś**. Rozgość się!`,
          '',
          `> -# ${EMOJI.pin} ︲ **Przypominamy**, że __nieprzestrzeganie__ naszego **regulaminu** może wiązać się z __karą__.`
        ].join('\n'),
        rows: [countRow],
        footer: panelFooter()
      });

      await channel.send(payload);
      console.log(`✅ LOBBY sent: ${member.user.tag}`);
    } catch (error) {
      console.log('❌ LOBBY error:', error);
    }
  });
};
