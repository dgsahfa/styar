const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  LabelBuilder,
  Events,
  MessageFlags
} = require('discord.js');
const { findPanelMessages, upsertPanel } = require('./panelManager');
const { getBannerUrl } = require('./flashBranding');
const {
  buildV2Panel,
  findComponentByCustomId,
  messageComponentText,
  panelTitle,
  panelFooter,
  SERVER_EMOJI
} = require('./componentsV2');
const store = require('./dataStore');

const EMOJI = {
  ticket: '<:chat:1531782938461470880>',
  pin: '<:pinezka:1531782665550958692>',
  warning: '<:wykrzyknik:1531782439427375156>',
  list: '<:ogloszenia:1531782725114265641>',
  clock: '<:czas:1531782924167418096>',
  arrow: '<a:strzalki_prawo:1531783232914325656>',
  middleman: '<:ludzie:1531782790209863710>',
  star: '<:gwiazdka:1531782993692070010>'
};

const OPINIE_CHANNEL_ID = '1531472721064624169';
const COUNTER_PREFIX = '│⭐・opinieˑklientów→';
const PANEL_STORE_KEY = `${OPINIE_CHANNEL_ID}:wystaw_opinie`;

function retryAfterMs(error) {
  const raw = Number(
    error?.retry_after ??
    error?.rawError?.retry_after ??
    error?.data?.retry_after ??
    error?.retryAfter ??
    0
  );

  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw > 1000 ? Math.ceil(raw) : Math.ceil(raw * 1000);
}

module.exports = client => {
  if (client.__flashshopOpinionsLoaded) return;
  client.__flashshopOpinionsLoaded = true;

  const settingsAtStart = store.read('settings');
  const savedCounter =
    settingsAtStart.opinionCounter &&
    typeof settingsAtStart.opinionCounter === 'object' &&
    !Array.isArray(settingsAtStart.opinionCounter)
      ? settingsAtStart.opinionCounter
      : {};

  const opinionIds = new Set(
    Array.isArray(savedCounter.messageIds)
      ? savedCounter.messageIds.map(String).filter(Boolean)
      : []
  );

  let renameTimer = null;
  let recountTimer = null;
  let renameRetryAt = 0;
  let renameInFlight = false;
  let renameQueued = false;
  let recountQueue = Promise.resolve();
  let publicationQueue = Promise.resolve();
  let reconcileInterval = null;

  function stars(num) {
    return EMOJI.star.repeat(Number(num || 0));
  }

  function desiredCounterName() {
    return `${COUNTER_PREFIX}${opinionIds.size}`;
  }

  function persistOpinionCounter() {
    const settings = store.read('settings');
    settings.opinionCounter = {
      ...(settings.opinionCounter || {}),
      version: 1,
      count: opinionIds.size,
      messageIds: [...opinionIds],
      channelId: OPINIE_CHANNEL_ID,
      counterPrefix: COUNTER_PREFIX,
      desiredChannelName: desiredCounterName(),
      updatedAt: new Date().toISOString()
    };
    store.write('settings', settings);
  }

  function ratingOptions() {
    return [1, 2, 3, 4, 5].map(number => ({
      label: `${number} / 5`,
      description: `Ocena ${number} na 5`,
      value: String(number),
      emoji: { id: '1531782993692070010', name: 'gwiazdka' }
    }));
  }

  function getModalSelectValue(fields, customId) {
    if (typeof fields?.getStringSelectValues === 'function') {
      const values = fields.getStringSelectValues(customId);
      if (Array.isArray(values) && values.length) return values[0];
    }

    const field = fields?.fields?.get(customId) || fields?.getField?.(customId);
    if (Array.isArray(field?.values) && field.values.length) return field.values[0];
    if (typeof field?.value === 'string') return field.value;
    return '';
  }

  function createOpinionModal() {
    const modal = new ModalBuilder()
      .setCustomId('opinia_modal')
      .setTitle('Potrzebne informacje.');

    const contentInput = new TextInputBuilder()
      .setCustomId('tresc')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Przykład: Wymiana zrealizowana ekspresowo, bardzo polecam.')
      .setRequired(true);

    const improveInput = new TextInputBuilder()
      .setCustomId('poprawic')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Przykład: Szybsze realizacje w weekendy.')
      .setRequired(true);

    const timeSelect = new StringSelectMenuBuilder()
      .setCustomId('opinia_czas')
      .setPlaceholder('Wybierz ocenę czasu realizacji.')
      .setRequired(true)
      .addOptions(ratingOptions());

    const transactionSelect = new StringSelectMenuBuilder()
      .setCustomId('opinia_przebieg')
      .setPlaceholder('Wybierz ocenę przebiegu transakcji.')
      .setRequired(true)
      .addOptions(ratingOptions());

    return modal.addLabelComponents(
      new LabelBuilder()
        .setLabel('TREŚĆ OPINII:')
        .setTextInputComponent(contentInput),
      new LabelBuilder()
        .setLabel('CO MOŻEMY POPRAWIĆ:')
        .setTextInputComponent(improveInput),
      new LabelBuilder()
        .setLabel('CZAS REALIZACJI:')
        .setDescription('Wybierz od 1 do 5 gwiazdek.')
        .setStringSelectMenuComponent(timeSelect),
      new LabelBuilder()
        .setLabel('PRZEBIEG TRANSAKCJI:')
        .setDescription('Wybierz od 1 do 5 gwiazdek.')
        .setStringSelectMenuComponent(transactionSelect)
    );
  }

  function isOpinionMessage(message) {
    const messageId = String(message?.id || '');
    if (!messageId) return false;
    if (findComponentByCustomId(message, 'wystaw_opinie')) return false;
    if (opinionIds.has(messageId)) return true;
    if (message.author?.id !== client.user?.id) return false;

    const embedText = (message.embeds || [])
      .map(embed => [
        embed?.title,
        embed?.description,
        embed?.footer?.text
      ].filter(Boolean).join('\n'))
      .join('\n');
    const searchable = `${messageComponentText(message)}\n${embedText}`.toLocaleLowerCase('pl-PL');

    return [
      'ɴᴏᴡᴀ ᴏᴘɪɴɪᴀ',
      'nowa opinia',
      'twórca opinii',
      'łączna opinia'
    ].some(marker => searchable.includes(marker));
  }

  async function renameCounterChannel(reason = 'synchronizacja opinii') {
    if (renameInFlight) {
      renameQueued = true;
      return false;
    }

    renameInFlight = true;
    const expectedName = desiredCounterName();
    try {
      const channel = await client.channels
        .fetch(OPINIE_CHANNEL_ID, { force: true })
        .catch(() => null);

      if (!channel || typeof channel.setName !== 'function') {
        console.error(`❌ LICZNIK OPINII: nie znaleziono kanału ${OPINIE_CHANNEL_ID}.`);
        return false;
      }

      if (channel.name === expectedName) {
        renameRetryAt = 0;
        return true;
      }

      const previousName = channel.name;
      await channel.setName(
        expectedName,
        `Flash Shop: ${reason}; ${opinionIds.size} opinii klientów`
      );
      renameRetryAt = 0;
      console.log(`✅ LICZNIK OPINII: ${previousName} → ${expectedName}`);
      return true;
    } catch (error) {
      const missingPermission =
        error?.code === 50013 || error?.rawError?.code === 50013;
      const limitedFor = retryAfterMs(error);
      const delay = missingPermission
        ? 5 * 60 * 1000
        : limitedFor > 0
          ? limitedFor + 500
          : 60 * 1000;

      renameRetryAt = Date.now() + delay;
      console.warn(
        missingPermission
          ? `❌ LICZNIK OPINII: bot potrzebuje uprawnienia Zarządzanie kanałami. Ponowna próba za ${Math.ceil(delay / 1000)} s.`
          : `⏳ LICZNIK OPINII: ${error?.message || error}. Ponowna próba za ${Math.ceil(delay / 1000)} s.`
      );
      scheduleCounterRename(delay, `${reason} — ponowna próba`);
      return false;
    } finally {
      renameInFlight = false;
      if (renameQueued) {
        renameQueued = false;
        scheduleCounterRename(250, 'najnowszy stan opinii');
      }
    }
  }

  function scheduleCounterRename(delay = 0, reason = 'zmiana liczby opinii') {
    const wait = Math.max(
      0,
      Number(delay) || 0,
      renameRetryAt - Date.now()
    );

    if (renameTimer) clearTimeout(renameTimer);
    renameTimer = setTimeout(() => {
      renameTimer = null;
      renameCounterChannel(reason).catch(error =>
        console.error('❌ LICZNIK OPINII:', error?.stack || error)
      );
    }, wait);
    renameTimer.unref?.();
  }

  async function recountOpinions(channel, reason = 'pełna synchronizacja historii') {
    recountQueue = recountQueue.then(async () => {
      const resolvedChannel = channel || await client.channels.fetch(OPINIE_CHANNEL_ID, { force: true });
      if (!resolvedChannel?.messages?.fetch) {
        throw new Error(`Brak dostępu do historii kanału ${OPINIE_CHANNEL_ID}.`);
      }

      const previouslyKnown = new Set(opinionIds);
      const freshIds = new Set();
      let before;
      let scanned = 0;

      while (true) {
        const batch = await resolvedChannel.messages.fetch({
          limit: 100,
          ...(before ? { before } : {})
        });

        if (!batch?.size) break;
        scanned += batch.size;

        for (const message of batch.values()) {
          if (previouslyKnown.has(String(message.id)) || isOpinionMessage(message)) {
            freshIds.add(String(message.id));
          }
        }

        before = batch.last()?.id;
        if (batch.size < 100 || !before) break;
      }

      opinionIds.clear();
      for (const messageId of freshIds) opinionIds.add(messageId);
      persistOpinionCounter();
      scheduleCounterRename(0, reason);
      console.log(`✅ LICZNIK OPINII: znaleziono ${opinionIds.size} opinii; sprawdzono ${scanned} wiadomości.`);
      return opinionIds.size;
    }).catch(error => {
      console.error(`❌ PRZELICZANIE OPINII (${reason}):`, error?.stack || error);
      scheduleCounterRename(0, 'zapisany stan po błędzie skanowania');
      return opinionIds.size;
    });

    return recountQueue;
  }

  function scheduleOpinionRecount(reason, delay = 1000) {
    if (recountTimer) clearTimeout(recountTimer);
    recountTimer = setTimeout(() => {
      recountTimer = null;
      recountOpinions(null, reason).catch(() => {});
    }, Math.max(0, Number(delay) || 0));
    recountTimer.unref?.();
  }

  function rememberOpinion(message, reason = 'nowa opinia') {
    const messageId = String(message?.id || '');
    if (!messageId || opinionIds.has(messageId)) return false;
    opinionIds.add(messageId);
    persistOpinionCounter();
    scheduleCounterRename(0, reason);
    return true;
  }

  function buildOpinionPanelPayload() {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('wystaw_opinie')
        .setLabel('Kliknij, aby wystawić opinię!')
        .setEmoji({ id: '1531782993692070010', name: 'gwiazdka' })
        .setStyle(ButtonStyle.Secondary)
    );

    return buildV2Panel({
      accentColor: 0xffd100,
      bannerUrl: getBannerUrl('opinions'),
      title: panelTitle('ꜰʟᴀꜱʜ ꜱʜᴏᴘ × ᴏᴘɪɴɪᴇ'),
      description: [
        `> ${EMOJI.arrow} **︲ Wystawiając** nam __opinię__ pokazujesz **innym**, co **__zadowoliło__** Cię u nas.`,
        `> ${EMOJI.arrow} **︲ Będziemy mega** __wdzięczni__ za wystawienie **__nam__ opinii** — buduje to __zaufanie__ do nas!`,
        `> ${EMOJI.arrow} **︲ Opinię** napiszesz __klikając__ przycisk **poniżej**.`
      ].join('\n'),
      rows: [row],
      footer: panelFooter()
    });
  }

  async function sendPanel() {
    const channel = await client.channels.fetch(OPINIE_CHANNEL_ID, { force: true });
    if (!channel) throw new Error('Nie znaleziono kanału opinii.');

    const message = await upsertPanel(channel, buildOpinionPanelPayload(), {
      customId: 'wystaw_opinie',
      componentTextIncludes: 'ꜰʟᴀꜱʜ ꜱʜᴏᴘ × ᴏᴘɪɴɪᴇ',
      maxScan: 1500
    });

    console.log('✅ Panel opinii zaktualizowany.');
    return message;
  }

  async function replacePanelAfterOpinion(channel) {
    const panels = new Map();
    const savedPanelId = store.getPanelMessageId?.(PANEL_STORE_KEY);

    if (savedPanelId && channel.messages?.fetch) {
      const savedPanel = await channel.messages.fetch(savedPanelId).catch(() => null);
      if (savedPanel && findComponentByCustomId(savedPanel, 'wystaw_opinie')) {
        panels.set(String(savedPanel.id), savedPanel);
      }
    }

    // Pełny skan jest tylko fallbackiem po migracji/starym ID, a nie częścią
    // każdej interakcji użytkownika.
    if (!panels.size) {
      const found = await findPanelMessages(channel, {
        customId: 'wystaw_opinie',
        maxScan: 200
      });
      for (const panel of found) panels.set(String(panel.id), panel);
    }

    for (const panel of panels.values()) {
      await panel.delete().catch(() => {});
    }

    const newPanel = await channel.send(buildOpinionPanelPayload());
    store.setPanelMessageId?.(PANEL_STORE_KEY, newPanel.id);
    return newPanel;
  }

  function queueOpinionPublication(channel, opinionPayload, userId) {
    const task = publicationQueue
      .catch(() => {})
      .then(async () => {
        const opinionMessage = await channel.send(opinionPayload);
        rememberOpinion(opinionMessage, `opinia użytkownika ${userId}`);
        await replacePanelAfterOpinion(channel);
        return opinionMessage;
      });

    publicationQueue = task;
    return task;
  }

  client.once(Events.ClientReady, async () => {
    try {
      const channel = await client.channels.fetch(OPINIE_CHANNEL_ID, { force: true });
      await sendPanel();
      await recountOpinions(channel, 'start bota');
    } catch (error) {
      console.error('❌ START OPINII:', error?.stack || error);
    }

    reconcileInterval = setInterval(() => {
      scheduleOpinionRecount('okresowa kontrola historii', 0);
    }, 10 * 60 * 1000);
    reconcileInterval.unref?.();
  });

  client.on(Events.InteractionCreate, async interaction => {
    if (interaction.isButton?.() && interaction.customId === 'wystaw_opinie') {
      return interaction.showModal(createOpinionModal());
    }

    if (!interaction.isModalSubmit?.() || interaction.customId !== 'opinia_modal') return;

    try {
      const tresc = interaction.fields.getTextInputValue('tresc').trim();
      const poprawic = interaction.fields.getTextInputValue('poprawic').trim();
      const czas = Number.parseInt(getModalSelectValue(interaction.fields, 'opinia_czas'), 10);
      const przebieg = Number.parseInt(getModalSelectValue(interaction.fields, 'opinia_przebieg'), 10);

      if (![czas, przebieg].every(value => Number.isInteger(value) && value >= 1 && value <= 5)) {
        return interaction.reply({
          content: `${EMOJI.warning} Nie udało się odczytać wybranych gwiazdek. Otwórz formularz ponownie.`,
          flags: MessageFlags.Ephemeral
        });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const channel = await client.channels.fetch(OPINIE_CHANNEL_ID, { force: true }).catch(() => null);
      if (!channel) {
        return interaction.editReply({
          content: `${EMOJI.warning} Nie znaleziono kanału opinii.`
        });
      }

      const laczna = Math.round((czas + przebieg) / 2);
      const opinionPayload = buildV2Panel({
        accentColor: 0xffd100,
        bannerUrl: getBannerUrl('opinions'),
        title: panelTitle('ꜰʟᴀꜱʜ ꜱʜᴏᴘ × ɴᴏᴡᴀ ᴏᴘɪɴɪᴀ', SERVER_EMOJI.star),
        description: [
          `${EMOJI.middleman} **︲ Twórca opinii:** ${interaction.user}`,
          `${EMOJI.arrow} **︲ Treść:** \`${tresc}\``,
          `${EMOJI.pin} **︲ Co możemy poprawić:** \`${poprawic}\``,
          '',
          `${EMOJI.clock} **︲ Czas realizacji:** ${stars(czas)}`,
          `${EMOJI.arrow} **︲ Przebieg transakcji:** ${stars(przebieg)}`,
          `${EMOJI.ticket} **︲ Łączna opinia:** ${stars(laczna)}`
        ].join('\n'),
        footer: panelFooter()
      });

      await queueOpinionPublication(
        channel,
        opinionPayload,
        interaction.user.id
      );

      return interaction.editReply({
        content: `${EMOJI.ticket} Twoja opinia została opublikowana.`
      });
    } catch (error) {
      console.error('❌ WYSTAWIANIE OPINII:', error?.stack || error);
      const content = `${EMOJI.warning} Nie udało się opublikować opinii. Spróbuj ponownie.`;

      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content }).catch(() => {});
      }
      return interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  });

  client.on(Events.MessageCreate, message => {
    if (message.channelId !== OPINIE_CHANNEL_ID || !isOpinionMessage(message)) return;
    rememberOpinion(message, `nowa wiadomość opinii ${message.id}`);
  });

  client.on(Events.MessageDelete, message => {
    if (message.channelId !== OPINIE_CHANNEL_ID) return;
    if (!opinionIds.delete(String(message.id))) return;
    persistOpinionCounter();
    scheduleCounterRename(0, `usunięcie opinii ${message.id}`);
  });

  client.on(Events.MessageBulkDelete, messages => {
    let changed = false;
    for (const message of messages.values()) {
      if (message.channelId !== OPINIE_CHANNEL_ID) continue;
      if (opinionIds.delete(String(message.id))) changed = true;
    }

    if (changed) {
      persistOpinionCounter();
      scheduleCounterRename(0, 'zbiorcze usunięcie opinii');
    }
  });

  client.on(Events.GuildChannelUpdate, (oldChannel, newChannel) => {
    if (newChannel?.id !== OPINIE_CHANNEL_ID) return;
    if (newChannel.name !== desiredCounterName()) {
      scheduleCounterRename(250, 'korekta nazwy kanału');
    }
  });
};
