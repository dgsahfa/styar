const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  MessageFlags,
  PermissionFlagsBits
} = require('discord.js');

const {
  buildV2Panel,
  messageComponentText,
  panelTitle
} = require('./componentsV2');
const { EMOJI, componentEmoji } = require('./emojis');
const { getBannerUrl } = require('./flashBranding');

const ON_HAND_CHANNEL_ID = '1531472721064624177';
const REALIZATOR_ROLE_ID = '1531472719504478227';
const BLACKLIST_ROLE_ID = '1531813456557244667';
const CATEGORY_UNCLAIMED_ID = '1531472720192082071';
const PRIMARY_SELLER_ID = process.env.ON_HAND_PRIMARY_SELLER_ID || '915963958169587722';
const SELLER_ROLE_ID = process.env.ON_HAND_SELLER_ROLE_ID || REALIZATOR_ROLE_ID;

const ACCENT_COLOR = 0x21c87a;
const ARROW_EMOJI = EMOJI.arrowRightAnimated;
const ALERT_EMOJI = EMOJI.exclamation;
const BANNER_NAME = [
  'flash-shop-stock-banner-compact.jpg',
  'flash-buy-banner-compact.jpg'
].find(name => fs.existsSync(path.join(__dirname, 'assets', name))) || null;
const BANNER_PATH = BANNER_NAME
  ? path.join(__dirname, 'assets', BANNER_NAME)
  : null;
const BANNER_URL = process.env.BANNER_ON_HAND_URL || (
  BANNER_PATH && fs.existsSync(BANNER_PATH)
    ? `attachment://${BANNER_NAME}`
    : getBannerUrl('priceList')
);

const openingTickets = new Set();
const pendingTicketInitializations = new Map();

function initializeTicketInBackground(ticket, createMessages) {
  if (!ticket?.id || pendingTicketInitializations.has(ticket.id)) return;

  const task = Promise.resolve()
    .then(createMessages)
    .catch(error => {
      console.error(`ON-HAND TICKET INIT ERROR ${ticket.id}:`, error);
    })
    .finally(() => {
      pendingTicketInitializations.delete(ticket.id);
    });

  pendingTicketInitializations.set(ticket.id, task);
}

async function safeTicketSend(ticket, payload, label) {
  try {
    return await ticket.send(payload);
  } catch (error) {
    console.error(`ON-HAND TICKET SEND ERROR ${ticket.id} (${label}):`, error);
    return null;
  }
}

function compactText(value, maxLength) {
  return String(value || '')
    .replace(/[`\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function formatPrice(value) {
  const price = compactText(value, 40);
  if (!price) return '';
  return /[a-ząćęłńóśźż]/i.test(price) ? price : `${price} PLN`;
}

function panelFiles() {
  if (!BANNER_URL?.startsWith('attachment://') || !BANNER_PATH || !fs.existsSync(BANNER_PATH)) {
    return [];
  }

  return [{ attachment: BANNER_PATH, name: BANNER_NAME }];
}

function listingButtons(sellerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`onhand_buy:${sellerId}`)
      .setLabel('Kliknij, aby kupić teraz')
      .setEmoji(componentEmoji('moneyAnimated'))
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`onhand_delete:${sellerId}`)
      .setLabel('Kliknij, aby usunąć ogłoszenie')
      .setEmoji(componentEmoji('trash'))
      .setStyle(ButtonStyle.Secondary)
  );
}

function listingPayload({ sellerId, product, quantity, price, negotiable, description }) {
  const descriptionRows = description
    ? [
        '',
        `### ${EMOJI.chat} × Dodatkowy opis:`,
        `> ${ARROW_EMOJI} ︲**Opis:** \`${description}\``
      ]
    : [];

  const payload = buildV2Panel({
    accentColor: ACCENT_COLOR,
    bannerUrl: BANNER_URL,
    bannerAfterRows: true,
    title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ᴏɴ ʜᴀɴᴅ', EMOJI.donation),
    description: [
      `### ${EMOJI.user} × Informacje o sprzedawcy:`,
      `> ${ARROW_EMOJI} ︲**Sprzedawca:** <@${sellerId}>`,
      '',
      `### ${EMOJI.announcements} × Szczegóły ogłoszenia:`,
      `> ${ARROW_EMOJI} ︲**Dostępny produkt:** \`${product}\``,
      `> ${ARROW_EMOJI} ︲**Ilość:** \`${quantity}\``,
      `> ${ARROW_EMOJI} ︲**Cena:** \`${price}\``,
      `> ${ARROW_EMOJI} ︲**Do negocjacji?:** ${negotiable ? EMOJI.yesAnimated : EMOJI.noAnimated} \`${negotiable ? 'TAK' : 'NIE'}\``,
      ...descriptionRows,
      '',
      `> -# ${ALERT_EMOJI} ︲**Chcesz kupić?** Kliknij przycisk poniżej, aby otworzyć zgłoszenie do sprzedawcy!`
    ].join('\n'),
    rows: [listingButtons(sellerId)],
    footer: `-# ${EMOJI.bot} © 2026 ғʟᴀѕʜ sʜᴏᴘ × ᴏɴ-ʜᴀɴᴅ`
  });

  const files = panelFiles();
  if (files.length) payload.files = files;
  payload.allowedMentions = { parse: [], users: [sellerId] };
  return payload;
}

function listingField(message, label, fallback = 'Brak danych', maxLength = 100) {
  const text = messageComponentText(message);
  const line = text
    .split('\n')
    .find(value => value.includes(`**${label}:**`));
  const match = line?.match(/`([^`]*)`/);
  return compactText(match?.[1] || fallback, maxLength);
}

function ticketButtons(sellerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`onhand_ticket_close:${sellerId}`)
      .setLabel('Zamknij ticket')
      .setEmoji(componentEmoji('trash'))
      .setStyle(ButtonStyle.Danger)
  );
}

function ticketCloseConfirmation(sellerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`onhand_ticket_confirm:${sellerId}`)
      .setLabel('Tak, zamknij')
      .setEmoji(componentEmoji('yesAnimated'))
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('onhand_ticket_cancel')
      .setLabel('Anuluj')
      .setEmoji(componentEmoji('noAnimated'))
      .setStyle(ButtonStyle.Secondary)
  );
}

function ticketPayload({ buyerId, sellerId, listingMessage }) {
  const product = listingField(listingMessage, 'Dostępny produkt');
  const quantity = listingField(listingMessage, 'Ilość');
  const price = listingField(listingMessage, 'Cena');
  const negotiable = listingField(listingMessage, 'Do negocjacji?');
  const description = listingField(
    listingMessage,
    'Opis',
    'Brak dodatkowego opisu',
    500
  );
  const negotiableEmoji = negotiable === 'TAK'
    ? EMOJI.yesAnimated
    : EMOJI.noAnimated;

  const payload = buildV2Panel({
    accentColor: ACCENT_COLOR,
    bannerUrl: BANNER_URL,
    title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ᴏɴ-ʜᴀɴᴅ ᴛɪᴄᴋᴇᴛ', EMOJI.moneyAnimated),
    description: [
      `### ${EMOJI.people} × Uczestnicy:`,
      `> ${ARROW_EMOJI} ︲**Kupujący:** <@${buyerId}>`,
      `> ${ARROW_EMOJI} ︲**Sprzedawca:** <@${sellerId}>`,
      '',
      `### ${EMOJI.announcements} × Szczegóły zakupu:`,
      `> ${ARROW_EMOJI} ︲**Produkt:** \`${product}\``,
      `> ${ARROW_EMOJI} ︲**Ilość:** \`${quantity}\``,
      `> ${ARROW_EMOJI} ︲**Cena:** \`${price}\``,
      `> ${ARROW_EMOJI} ︲**Do negocjacji?:** ${negotiableEmoji} \`${negotiable}\``,
      `> ${ARROW_EMOJI} ︲**Opis sprzedawcy:** \`${description}\``,
      `> ${ARROW_EMOJI} ︲**Ogłoszenie:** [przejdź do wiadomości](${listingMessage.url})`,
      '',
      `> -# ${ALERT_EMOJI} ︲Ustal szczegóły transakcji ze sprzedawcą na tym kanale.`
    ].join('\n'),
    rows: [ticketButtons(sellerId)],
    footer: `-# ${EMOJI.bot} © 2026 ғʟᴀѕʜ sʜᴏᴘ × ᴏɴ-ʜᴀɴᴅ`
  });

  const files = panelFiles();
  if (files.length) payload.files = files;
  payload.allowedMentions = { parse: [], users: [buyerId, sellerId] };
  return payload;
}

function cleanChannelPart(value) {
  return String(value || 'kupujacy')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'kupujacy';
}

function canPublish(member, userId) {
  return Boolean(
    userId === PRIMARY_SELLER_ID ||
    member?.roles?.cache?.has(SELLER_ROLE_ID) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator)
  );
}

function canDeleteListing(interaction, sellerId) {
  return Boolean(
    interaction.user.id === sellerId ||
    interaction.member?.permissions?.has(PermissionFlagsBits.Administrator)
  );
}

function isSnowflake(value) {
  return /^\d{17,20}$/.test(String(value || ''));
}

function isListingInteraction(interaction, sellerId) {
  return Boolean(
    isSnowflake(sellerId) &&
    interaction.channelId === ON_HAND_CHANNEL_ID &&
    interaction.message?.author?.id === interaction.client.user?.id
  );
}

function isOnHandTicket(interaction, sellerId) {
  const topicParts = String(interaction.channel?.topic || '').split(':');
  return Boolean(
    isSnowflake(sellerId) &&
    topicParts[1] === 'onhand' &&
    topicParts[2] === sellerId
  );
}

function canCloseTicket(interaction, sellerId) {
  const buyerId = String(interaction.channel?.topic || '').split(':')[0];
  return Boolean(
    interaction.user.id === sellerId ||
    interaction.user.id === buyerId ||
    interaction.member?.roles?.cache?.has(REALIZATOR_ROLE_ID) ||
    interaction.member?.permissions?.has(PermissionFlagsBits.ManageChannels) ||
    interaction.member?.permissions?.has(PermissionFlagsBits.Administrator)
  );
}

async function isBlacklisted(interaction) {
  if (interaction.member?.roles?.cache?.has(BLACKLIST_ROLE_ID)) return true;
  const member = await interaction.guild?.members
    .fetch({ user: interaction.user.id, force: true })
    .catch(() => null);
  return Boolean(member?.roles?.cache?.has(BLACKLIST_ROLE_ID));
}

async function handleCreateListing(interaction) {
  if (!canPublish(interaction.member, interaction.user.id)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Nie masz uprawnień do publikowania ogłoszeń on-hand.`,
      flags: MessageFlags.Ephemeral
    });
  }

  const product = compactText(interaction.options.getString('produkt', true), 80);
  const quantity = interaction.options.getInteger('ilosc', true);
  const price = formatPrice(interaction.options.getString('cena', true));
  const negotiable = interaction.options.getBoolean('negocjacja', true);
  const description = compactText(
    interaction.options.getString('opis', false),
    500
  );

  if (!product || !price) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Produkt i cena nie mogą być puste.`,
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const channel = await interaction.client.channels
    .fetch(ON_HAND_CHANNEL_ID, { force: true })
    .catch(() => null);

  if (
    !channel?.isTextBased?.() ||
    typeof channel.send !== 'function' ||
    channel.guildId !== interaction.guildId
  ) {
    return interaction.editReply(
      `${EMOJI.noAnimated} Kanał on-hand <#${ON_HAND_CHANNEL_ID}> nie jest dostępny dla bota.`
    );
  }

  let listingMessage = null;

  try {
    listingMessage = await channel.send(listingPayload({
      sellerId: interaction.user.id,
      product,
      quantity,
      price,
      negotiable,
      description
    }));

  } catch (error) {
    throw error;
  }

  await interaction.editReply(
    `${EMOJI.yesAnimated} Ogłoszenie zostało opublikowane: ${listingMessage.url}`
  ).catch(error => {
    console.error('ON-HAND CONFIRMATION ERROR:', error?.stack || error);
  });

  return listingMessage;
}

async function handleDeleteListing(interaction, sellerId, pingMessageId) {
  if (!isListingInteraction(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} To nie jest prawidłowe ogłoszenie on-hand.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (!canDeleteListing(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Tylko sprzedawca lub administracja może usunąć to ogłoszenie.`,
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const pingMessage = isSnowflake(pingMessageId)
    ? await interaction.channel.messages.fetch(pingMessageId).catch(() => null)
    : null;

  await interaction.message.delete();
  if (pingMessage) await pingMessage.delete().catch(() => {});

  return interaction.editReply(`${EMOJI.yesAnimated} Ogłoszenie zostało usunięte.`);
}

async function handleBuy(interaction, sellerId) {
  if (!isListingInteraction(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} To nie jest prawidłowe ogłoszenie on-hand.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (!interaction.guild) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Tickety można otwierać tylko na serwerze.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.user.id === sellerId) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Nie możesz kupić własnego ogłoszenia.`,
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (await isBlacklisted(interaction)) {
    return interaction.editReply(
      `${EMOJI.noAnimated} Nie możesz utworzyć ticketa, ponieważ jesteś na Blackliście.`
    );
  }

  const seller = await interaction.guild.members
    .fetch({ user: sellerId, force: true })
    .catch(() => null);

  if (!seller) {
    return interaction.editReply(
      `${EMOJI.noAnimated} Sprzedawca nie jest już dostępny na tym serwerze.`
    );
  }

  const ticketTopic = `${interaction.user.id}:onhand:${sellerId}:${interaction.message.id}`;
  const existing = interaction.guild.channels.cache.find(
    channel => channel.topic?.startsWith(`${interaction.user.id}:`)
  );

  if (existing) {
    return interaction.editReply(`${EMOJI.exclamation} Masz już otwarty ticket: ${existing}`);
  }

  const lockKey = `${interaction.guildId}:${interaction.user.id}`;
  if (openingTickets.has(lockKey)) {
    return interaction.editReply(`${EMOJI.exclamation} Twój ticket jest już tworzony.`);
  }

  openingTickets.add(lockKey);
  let ticket = null;

  try {
    ticket = await interaction.guild.channels.create({
      name: `unlock-on-hand-${cleanChannelPart(interaction.user.username)}-${interaction.message.id.slice(-4)}`,
      parent: CATEGORY_UNCLAIMED_ID,
      topic: ticketTopic,
      type: ChannelType.GuildText,
      permissionOverwrites: [
        {
          id: interaction.guild.id,
          deny: [PermissionFlagsBits.ViewChannel]
        },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ]
        },
        {
          id: sellerId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks
          ]
        },
        {
          id: interaction.client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.ManageMessages
          ]
        },
        {
          id: REALIZATOR_ROLE_ID,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageMessages
          ]
        }
      ],
      reason: `Zakup on-hand: ${interaction.user.tag} -> ${seller.user.tag}`
    });

  } finally {
    openingTickets.delete(lockKey);
  }

  try {
    await interaction.editReply(`${EMOJI.yesAnimated} Ticket został utworzony: ${ticket}`);
  } finally {
    initializeTicketInBackground(ticket, async () => {
      const mentionedUsers = [...new Set([interaction.user.id, sellerId])];

      await safeTicketSend(ticket, {
        content: `${mentionedUsers.map(id => `<@${id}>`).join(' ')} <@&${REALIZATOR_ROLE_ID}>`,
        allowedMentions: {
          users: mentionedUsers,
          roles: [REALIZATOR_ROLE_ID]
        }
      }, 'ping');

      await safeTicketSend(ticket, ticketPayload({
        buyerId: interaction.user.id,
        sellerId,
        listingMessage: interaction.message
      }), 'panel');
    });
  }

  return ticket;
}

async function handleTicketClose(interaction, sellerId) {
  if (!isOnHandTicket(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} To nie jest prawidłowy ticket on-hand.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (!canCloseTicket(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Nie możesz zamknąć tego ticketa.`,
      flags: MessageFlags.Ephemeral
    });
  }

  return interaction.reply({
    content: `${EMOJI.exclamation} Czy na pewno chcesz zamknąć ten ticket?`,
    components: [ticketCloseConfirmation(sellerId)],
    flags: MessageFlags.Ephemeral
  });
}

async function handleTicketCloseConfirm(interaction, sellerId) {
  if (!isOnHandTicket(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} To nie jest prawidłowy ticket on-hand.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (!canCloseTicket(interaction, sellerId)) {
    return interaction.reply({
      content: `${EMOJI.noAnimated} Nie możesz zamknąć tego ticketa.`,
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.update({
    content: `${EMOJI.trash} Ticket zostanie zamknięty za chwilę.`,
    components: []
  });

  setTimeout(() => {
    interaction.channel.delete('Ticket on-hand zamknięty').catch(error => {
      console.error('ON-HAND TICKET DELETE ERROR:', error?.stack || error);
    });
  }, 1200);
}

module.exports = client => {
  if (client.__onHandLoaded) return;
  client.__onHandLoaded = true;

  client.on(Events.InteractionCreate, async interaction => {
    try {
      if (
        interaction.isChatInputCommand?.() &&
        interaction.commandName === 'on-hand'
      ) {
        return await handleCreateListing(interaction);
      }

      if (!interaction.isButton?.()) return;

      const [action, sellerId, extraId] = String(interaction.customId || '').split(':');

      if (action === 'onhand_buy') {
        return await handleBuy(interaction, sellerId);
      }

      if (action === 'onhand_delete') {
        return await handleDeleteListing(interaction, sellerId, extraId);
      }

      if (action === 'onhand_ticket_close') {
        return await handleTicketClose(interaction, sellerId);
      }

      if (action === 'onhand_ticket_confirm') {
        return await handleTicketCloseConfirm(interaction, sellerId);
      }

      if (action === 'onhand_ticket_cancel') {
        return await interaction.update({
          content: `${EMOJI.noAnimated} Anulowano zamykanie ticketa.`,
          components: []
        });
      }
    } catch (error) {
      console.error('ON-HAND ERROR:', error?.stack || error);
      const content = `${EMOJI.noAnimated} Wystąpił błąd podczas obsługi on-hand. Spróbuj ponownie.`;

      if (interaction.deferred) {
        await interaction.editReply({ content }).catch(() => {});
      } else if (interaction.replied) {
        await interaction.followUp({
          content,
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      } else if (interaction.isRepliable?.()) {
        await interaction.reply({
          content,
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
};
