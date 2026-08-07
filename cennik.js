const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  Events,
  MessageFlags
} = require('discord.js');
const { upsertPanel } = require('./panelManager');
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter, SERVER_EMOJI } = require('./componentsV2');
const { EMOJI, componentEmoji } = require('./emojis');

const CHANNEL_ID = '1531472721064624176';
const MENU_ID = 'flashshop_cennik';
const ACCENT_COLOR = 0xffd100;
const BANNER_URL = getBannerUrl('priceList');
const PRICE_NOTICE = `> -# ${EMOJI.priceNotice} ︲ **Ceny mogą się zmienić.** Aby potwierdzić aktualną cenę, zapytaj na tickecie.`;
const inline = value => '`' + String(value) + '`';

function priceRow(emoji, label, duration, price, note = '') {
  const noteText = note ? ` ${note}` : '';
  const durationText = duration ? ` — ${inline(duration)} • ` : ' — ';
  return `> ${emoji} ︲ **${label}**${noteText}${durationText}**${inline(price)}**`;
}

function buildPricePanel(title, description, rows = []) {
  return buildV2Panel({
    accentColor: ACCENT_COLOR,
    bannerUrl: BANNER_URL,
    bannerFirst: false,
    title: panelTitle(`ғʟᴀѕʜ sʜᴏᴘ × ${title}`, SERVER_EMOJI.shop),
    description: String(description || '').trim(),
    rows,
    footer: panelFooter()
  });
}

function createMenu() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(MENU_ID)
    .setPlaceholder('Wybierz interesującą Cię kategorię...')
    .addOptions(
      {
        label: 'Members i Pullki',
        description: 'Real members oraz polskie pullki',
        value: 'members',
        emoji: componentEmoji('people')
      },
      {
        label: 'Streaming',
        description: 'YouTube, Netflix, Spotify i więcej',
        value: 'streaming',
        emoji: componentEmoji('youtube')
      },
      {
        label: 'Social Boost',
        description: 'Instagram, TikTok, YouTube i inne',
        value: 'socialboost',
        emoji: componentEmoji('instagram')
      },
      {
        label: 'Nitro, Boosty i dekoracje',
        description: 'Nitro, Server Boosty oraz dekoracje',
        value: 'nitro_boosts',
        emoji: componentEmoji('nitroAnimated')
      },
      {
        label: 'Brawl Stars',
        description: 'Boost i Carry do wybranej rangi',
        value: 'brawl_stars',
        emoji: componentEmoji('brawlStars')
      },
      {
        label: 'Dostawcy',
        description: 'Dostęp do sprawdzonych dostawców',
        value: 'suppliers',
        emoji: componentEmoji('people')
      }
    );

  return new ActionRowBuilder().addComponents(menu);
}

function panelPayload() {
  return buildPricePanel('ᴄᴇɴɴɪᴋ', [
    `> ${EMOJI.arrowRightAnimated} ︲ Wybierz kategorię z menu poniżej, aby zobaczyć aktualne produkty i ceny.`,
    '',
    `> ${EMOJI.rocket} ︲ Szybka realizacja`,
    `> ${EMOJI.legit} ︲ Bezpieczne transakcje`,
    `> ${EMOJI.moneyAnimated} ︲ Aktualny cennik Flash Shop`,
    '',
    PRICE_NOTICE
  ].join('\n'), [createMenu()]);
}

function membersPanel() {
  return buildPricePanel('ᴍᴇᴍʙᴇʀѕ & ᴘᴜʟʟᴋɪ', [
    `### ${EMOJI.people} ︲ Real Members`,
    `> ${EMOJI.arrowRightAnimated} ︲ Zagraniczni członkowie — minimum ${inline('500 osób')}.`,
    priceRow(EMOJI.people, '500 osób', null, '6.50 PLN'),
    priceRow(EMOJI.people, '800 osób', null, '10.25 PLN'),
    priceRow(EMOJI.people, '1 000 osób', null, '13.00 PLN'),
    priceRow(EMOJI.people, '2 000 osób', null, '25.00 PLN'),
    '',
    `### ${EMOJI.user} ︲ Pullki`,
    `> ${EMOJI.arrowRightAnimated} ︲ Polskie, najwyższa jakość.`,
    priceRow(EMOJI.people, '500 osób', null, '8.00 PLN'),
    priceRow(EMOJI.people, '1 000 osób', null, '14.50 PLN'),
    priceRow(EMOJI.people, '2 000 osób', null, '27.00 PLN'),
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function streamingPanel() {
  return buildPricePanel('ѕᴛʀᴇᴀᴍɪɴɢ', [
    `### ${EMOJI.youtube} ︲ Streaming`,
    priceRow(EMOJI.youtube, 'YouTube Premium Full Access', 'Lifetime', '8.00 PLN'),
    priceRow(EMOJI.disneyPlus, 'Disney+ NFA', 'Lifetime', '3.00 PLN'),
    priceRow(EMOJI.netflixOffer, 'Netflix KEY / Auto Replacement / Premium 4K', 'Lifetime', '6.00 PLN'),
    priceRow(EMOJI.star, 'Duolingo Plus', 'Lifetime', '3.00 PLN'),
    priceRow(EMOJI.star, 'Prime Video Full Access', 'Lifetime', '9.00 PLN'),
    priceRow(EMOJI.spotifyStreaming, 'Spotify Premium Full Access', '2 miesiące', '7.00 PLN', '*(zapytaj o dostępność)*'),
    priceRow(EMOJI.hboMax, 'HBO Max', 'Lifetime', '4.00 PLN'),
    priceRow(EMOJI.capcutPro, 'CapCut Pro', 'Lifetime', '5.00 PLN', '*(działa tylko w przeglądarce)*'),
    priceRow(EMOJI.spotifyStreaming, 'Spotify Premium KEY', '12 miesięcy', '10.00 PLN'),
    priceRow(EMOJI.spotifyStreaming, 'Spotify Premium Full Access', 'Lifetime', '17.00 PLN'),
    priceRow(EMOJI.youtube, 'YouTube Premium', '1 miesiąc', '10.00 PLN'),
    priceRow(EMOJI.chatgptPlus, 'ChatGPT Premium', 'Lifetime', '20.00 PLN', '*(działa w przeglądarce)*'),
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function socialBoostPanel() {
  return buildPricePanel('ѕᴏᴄɪᴀʟ ʙᴏᴏѕᴛ', [
    `### ${EMOJI.exchange} ︲ Social Boost`,
    priceRow(EMOJI.exchange, 'Stronka do Social Boost', null, '7.00 PLN'),
    `> ${EMOJI.arrowRightAnimated} ︲ Cena boostów zależy od platformy oraz wybranej ilości.`,
    `> ${EMOJI.instagram} ${EMOJI.tiktok} ${EMOJI.youtube} ${EMOJI.facebook} ︲ Oferujemy między innymi followersów, wyświetlenia i polubienia.`,
    `> -# ${EMOJI.arrowRightAnimated} ︲ Dostępne są Instagram, TikTok, YouTube, Facebook i inne platformy.`,
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function nitroBoostsPanel() {
  return buildPricePanel('ɴɪᴛʀᴏ, ʙᴏᴏѕᴛʏ & ᴅᴇᴋᴏʀᴀᴄᴊᴇ', [
    `### ${EMOJI.nitroAnimated} ︲ Nitro`,
    priceRow(EMOJI.nitroAnimated, 'Nitro Boost — gift link / bez gwarancji', null, '20.00 PLN'),
    priceRow(EMOJI.nitroAnimated, 'Nitro Boost — gift link / pełna gwarancja', null, '23.00 PLN'),
    '',
    `### ${EMOJI.boost} ︲ Server Boosty`,
    priceRow(EMOJI.boost, 'Server Boost 14× / 1 miesiąc', null, '18.00 PLN'),
    priceRow(EMOJI.boost, 'Server Boost 14× / 3 miesiące', null, '45.00 PLN'),
    '',
    `### ${EMOJI.star} ︲ Dodatki`,
    `> ${EMOJI.star} ︲ **Wszystkie dekoracje** — cena zależna od wybranej dekoracji.`,
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function brawlStarsPanel() {
  return buildPricePanel('ʙʀᴀᴡʟ ꜱᴛᴀʀѕ', [
    `### ${EMOJI.brawlStars} ︲ Rangi`,
    `> ${EMOJI.brawlStars} ︲ **Diament 1 → Mythic 1:** **27 PLN**`,
    `> ${EMOJI.brawlStars} ︲ **Mythic 1 → Legendarna 1:** **60 PLN**`,
    `> ${EMOJI.brawlStars} ︲ **Legendarna 1 → Master 1:** **135 PLN**`,
    `> ${EMOJI.brawlStars} ︲ **Master 1 → Pro:** **750 PLN**`,
    '',
    `### ${EMOJI.brawlStars} ︲ Boost`,
    `> ${EMOJI.arrowRightAnimated} ︲ Po płatności przekazujesz nam konto. Nie loguj się na nie, dopóki nie otrzymasz informacji o zakończeniu usługi.`,
    `> -# ${EMOJI.arrowRightAnimated} ︲ Odbierasz konto z wbitą wybraną rangą.`,
    '',
    `### ${EMOJI.brawlStars} ︲ Carry`,
    `> ${EMOJI.arrowRightAnimated} ︲ Grasz z profesjonalnymi graczami, którzy wycarryują Cię na wybraną rangę.`,
    `> -# ${EMOJI.arrowRightAnimated} ︲ Carry kosztuje **2× więcej** niż Boost (np. Diament 1 → Mythic 1: **54 PLN**).`,
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function suppliersPanel() {
  return buildPricePanel('ᴅᴏѕᴛᴀᴡᴄʏ', [
    `### ${EMOJI.people} ︲ Dostawcy`,
    priceRow(EMOJI.nitroAnimated, 'Dostawca Nitro', null, '20.00 PLN'),
    priceRow(EMOJI.youtube, 'Dostawca streamingów — 1 z 3', null, '10.00 PLN'),
    priceRow(EMOJI.youtube, 'Dostawcy streamingów — 3 z 3', null, '23.00 PLN'),
    priceRow(EMOJI.people, 'Polski dostawca wszystkiego', null, '35.00 PLN'),
    priceRow(EMOJI.steam, 'Dostawca kont do gier', null, '15.00 PLN'),
    priceRow(EMOJI.boost, 'Dostawca boostów', null, '20.00 PLN'),
    priceRow(EMOJI.people, 'Dostawca Members', null, '10.00 PLN'),
    '',
    `### ${EMOJI.moneyAnimated} ︲ Pakiet All Dostawcy`,
    `> ${EMOJI.moneyAnimated} ︲ **All dostawcy** — **${inline('100.00 PLN')}**`,
    `> ${EMOJI.yesAnimated} ︲ Każdy dostawca ma gwarancję niskich cen.`,
    `> -# ${EMOJI.arrowRightAnimated} ︲ Kupując pakiet **All dostawcy**, otrzymujesz **15% rabatu** na kolejne zakupy.`,
    '',
    PRICE_NOTICE
  ].join('\n'));
}

function pricePanel(category) {
  switch (category) {
    case 'members': return membersPanel();
    case 'streaming': return streamingPanel();
    case 'socialboost': return socialBoostPanel();
    case 'nitro_boosts': return nitroBoostsPanel();
    case 'brawl_stars': return brawlStarsPanel();
    case 'suppliers': return suppliersPanel();
    default:
      return buildPricePanel('ʙłąᴅ', `${EMOJI.noAnimated} ︲ Nie rozpoznano wybranej kategorii.`);
  }
}

module.exports = client => {
  if (client.__flashshopPriceListLoaded) return;
  client.__flashshopPriceListLoaded = true;

  client.once(Events.ClientReady, async () => {
    try {
      const channel = await client.channels.fetch(CHANNEL_ID, { force: true });
      if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
        throw new Error(`Kanał cennika ${CHANNEL_ID} nie jest dostępny.`);
      }

      await upsertPanel(channel, panelPayload(), {
        panelKey: 'price-list',
        customId: MENU_ID,
        componentTextIncludes: 'Flash Shop',
        maxScan: 300
      });
      console.log('✅ Cennik zaktualizowany');
    } catch (error) {
      console.error('❌ Cennik:', error?.stack || error);
    }
  });

  const handlePriceMenu = async interaction => {
    if (!interaction.isStringSelectMenu?.() || interaction.customId !== MENU_ID) return;

    try {
      return interaction.reply({
        ...pricePanel(interaction.values?.[0]),
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
      });
    } catch (error) {
      console.error('❌ Menu cennika:', error?.stack || error);
      const payload = buildPricePanel('ʙłąᴅ', `${EMOJI.noAnimated} ︲ Nie udało się wyświetlić cennika. Spróbuj ponownie za chwilę.`);

      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ ...payload, content: null, embeds: [] }).catch(() => {});
      }

      return interaction.reply({
        ...payload,
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2
      }).catch(() => {});
    }
  };

  client.prependListener(Events.InteractionCreate, handlePriceMenu);
};
