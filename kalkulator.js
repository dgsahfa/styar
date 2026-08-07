const {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  Events
} = require("discord.js");
const { upsertPanel } = require("./panelManager");
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter, SERVER_EMOJI } = require('./componentsV2');

module.exports = async (client) => {
  const CHANNEL_ID = "1531472721366487122";
  const SEPARATOR = "-----------------------";

  const EMOJI = {
    blik: "<:blik:1531787093829877860>",
    paypal: "<:paypal:1531787060002816170>",
    crypto: "<:crypto:1532135351177711846>",
    ltc: "<:ltc:1531787035701149859>",
    psc: "<:psc:1532134536035434667>",
    skrill: "<:SKRILL:1531787166005465149>",
    money: "<a:money:1531783276513988658>",
    arrow: "<a:Arrow_White:1531783232914325656>",
    box: "<:box:1531782908774449323>"
  };

  const rateDescriptions = {
    BLIK: [
      `${EMOJI.blik} **BLIK** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **2%**`,
      `${EMOJI.blik} **BLIK** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **8%**`,
      `${EMOJI.blik} **BLIK** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **8%**`,
      `${EMOJI.blik} **BLIK** -> ${EMOJI.skrill} **SKRILL** - Prowizja wynosi: **2%**`
    ],
    KODBLIK: [
      `${EMOJI.blik} **KOD BLIK** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **6%**`,
      `${EMOJI.blik} **KOD BLIK** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **11%**`,
      `${EMOJI.blik} **KOD BLIK** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **11%**`,
      `${EMOJI.blik} **KOD BLIK** -> ${EMOJI.skrill} **SKRILL** - Prowizja wynosi: **6%**`
    ],
    LTC: [
      `${EMOJI.ltc} **LTC** -> ${EMOJI.blik} **BLIK** - Prowizja wynosi: **4%**`,
      `${EMOJI.ltc} **LTC** -> ${EMOJI.blik} **KOD BLIK** - Prowizja wynosi: **4%**`,
      `${EMOJI.ltc} **LTC** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **4%**`,
      `${EMOJI.ltc} **LTC** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **4%**`
    ],
    PSC: [
      `${EMOJI.psc} **PSC** -> ${EMOJI.blik} **BLIK** - Prowizja wynosi: **11%**`,
      `${EMOJI.psc} **PSC** -> ${EMOJI.blik} **KOD BLIK** - Prowizja wynosi: **11%**`,
      `${EMOJI.psc} **PSC** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **11%**`,
      `${EMOJI.psc} **PSC** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **13%**`,
      `${EMOJI.psc} **PSC** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **13%**`,
      `${EMOJI.psc} **PSC** -> ${EMOJI.skrill} **SKRILL** - Prowizja wynosi: **11%**`
    ],
    PAYPAL: [
      `${EMOJI.paypal} **PAYPAL** -> ${EMOJI.blik} **BLIK** - Prowizja wynosi: **9%**`,
      `${EMOJI.paypal} **PAYPAL** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **9%**`,
      `${EMOJI.paypal} **PAYPAL** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **9%**`,
      `${EMOJI.paypal} **PAYPAL** -> ${EMOJI.skrill} **SKRILL** - Prowizja wynosi: **9%**`
    ],
    CRYPTO: [
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.blik} **BLIK** - Prowizja wynosi: **4%**`,
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.blik} **KOD BLIK** - Prowizja wynosi: **4%**`,
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **4%**`,
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **4%**`,
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **4%**`,
      `${EMOJI.crypto} **CRYPTO** -> ${EMOJI.skrill} **SKRILL** - Prowizja wynosi: **4%**`
    ],
    SKRILL: [
      `${EMOJI.skrill} **SKRILL** -> ${EMOJI.blik} **BLIK** - Prowizja wynosi: **9%**`,
      `${EMOJI.skrill} **SKRILL** -> ${EMOJI.blik} **KOD BLIK** - Prowizja wynosi: **9%**`,
      `${EMOJI.skrill} **SKRILL** -> ${EMOJI.paypal} **PAYPAL** - Prowizja wynosi: **9%**`,
      `${EMOJI.skrill} **SKRILL** -> ${EMOJI.crypto} **CRYPTO** - Prowizja wynosi: **9%**`,
      `${EMOJI.skrill} **SKRILL** -> ${EMOJI.ltc} **LTC** - Prowizja wynosi: **9%**`
    ]
  };

  function menuOptions() {
    return [
      { label: "BLIK", value: "BLIK", emoji: { id: "1531787093829877860", name: "blik" } },
      { label: "KOD BLIK", value: "KODBLIK", emoji: { id: "1531787093829877860", name: "blik" } },
      { label: "LTC", value: "LTC", emoji: { id: "1531787035701149859", name: "ltc" } },
      { label: "PSC", value: "PSC", emoji: { id: "1532134536035434667", name: "psc" } },
      { label: "PAYPAL", value: "PAYPAL", emoji: { id: "1531787060002816170", name: "paypal" } },
      { label: "CRYPTO", value: "CRYPTO", emoji: { id: "1532135351177711846", name: "crypto" } },
      { label: "SKRILL", value: "SKRILL", emoji: { id: "1531787166005465149", name: "SKRILL" } }
    ];
  }

  async function sendPanel() {
    const channel = await client.channels.fetch(CHANNEL_ID);
    if (!channel) return;

    const menu = new StringSelectMenuBuilder()
      .setCustomId("show_rates")
      .setPlaceholder("Wybierz typ wymiany.")
      .addOptions(menuOptions());

    const payload = buildV2Panel({
      accentColor: 0xffd100,
      bannerUrl: getBannerUrl('rates'),
      title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ʟɪѕᴛᴀ ᴘʀᴏᴡɪᴢᴊɪ', SERVER_EMOJI.money),
      description: [
        `> ${EMOJI.money} **︲ Ciekawi Cię nasza lista prowizji?**`,
        '',
        `> ${EMOJI.arrow} **︲ Wybierz typ wymiany poniżej**, aby dowiedzieć się więcej!`
      ].join('\n'),
      rows: [new ActionRowBuilder().addComponents(menu)],
      footer: panelFooter()
    });

    await upsertPanel(channel, payload, {
      customId: "show_rates",
      componentTextIncludes: 'ʟɪѕᴛᴀ ᴘʀᴏᴡɪᴢᴊɪ'
    });

    console.log("Panel prowizji zaktualizowany");
  }

  if (client.isReady()) {
    sendPanel();
  } else {
    client.once(Events.ClientReady, sendPanel);
  }

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isStringSelectMenu()) return;
    if (interaction.customId !== "show_rates") return;

    const type = interaction.values[0];
    const description = [
      ...(rateDescriptions[type] || []),
      "",
      SEPARATOR,
      "",
      `${EMOJI.arrow} Minimalna prowizja wynosi: **3 PLN**`
    ].join("\n");

    const embed = new EmbedBuilder()
      .setColor("#ffd100")
      .setTitle(`Flash Shop >> ${type}`)
      .setDescription(description)
      .setFooter({ text: "© 2026 Flash Shop" });

    return interaction.reply({
      embeds: [embed],
      flags: 64
    });
  });
};
