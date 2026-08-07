const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags
} = require('discord.js');
const { findPanelMessage, upsertPanel } = require('./panelManager');
const { getBannerUrl } = require('./flashBranding');
const {
  buildV2Panel,
  findComponentByCustomId,
  panelTitle,
  panelFooter
} = require('./componentsV2');
const { EMOJI, componentEmoji } = require('./emojis');
const store = require('./dataStore');

const CHANNEL_ID = '1531472721064624168';
const COUNTER_PREFIX = '│🤔・zaznaczˑreakcje→';
const COUNTER_SUFFIX = '!';
const DEFAULT_YES_VOTES = 1;
const DEFAULT_NO_VOTES = 1;

function safeCount(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0
    ? Math.floor(parsed)
    : Math.max(0, Math.floor(Number(fallback) || 0));
}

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
  // Zabezpieczenie przed podwójnym załadowaniem modułu.
  if (client.__flashshopReactionLegitLoaded) return;
  client.__flashshopReactionLegitLoaded = true;

  const settingsAtStart = store.read('settings');
  const savedPoll =
    settingsAtStart.reactionLegitPoll &&
    typeof settingsAtStart.reactionLegitPoll === 'object' &&
    !Array.isArray(settingsAtStart.reactionLegitPoll)
      ? settingsAtStart.reactionLegitPoll
      : {};

  const userVotes = new Map(
    Object.entries(savedPoll.userVotes || {})
      .filter(([, vote]) => vote === 'yes' || vote === 'no')
  );

  let yesVotes = safeCount(savedPoll.yesVotes, DEFAULT_YES_VOTES);
  let noVotes = safeCount(savedPoll.noVotes, DEFAULT_NO_VOTES);

  const savedYesUsers = [...userVotes.values()].filter(vote => vote === 'yes').length;
  const savedNoUsers = [...userVotes.values()].filter(vote => vote === 'no').length;

  // Starsza wersja panelu miała po jednym głosie startowym na obu przyciskach.
  // Wyliczamy bazę z zapisanych danych, aby nie doliczać jej do licznika kanału.
  const baselineYesVotes = safeCount(
    savedPoll.baselineYesVotes,
    Math.max(0, yesVotes - savedYesUsers)
  );
  const baselineNoVotes = safeCount(
    savedPoll.baselineNoVotes,
    Math.max(0, noVotes - savedNoUsers)
  );

  let totalSelections = safeCount(
    savedPoll.totalSelections,
    userVotes.size
  );
  let legitMessageId = null;
  let renameTimer = null;
  let renameRetryAt = 0;
  let renameInFlight = false;
  let renameQueued = false;
  let reconcileInterval = null;

  function desiredCounterName() {
    return `${COUNTER_PREFIX}${totalSelections}${COUNTER_SUFFIX}`;
  }

  function counterFromChannelName(name) {
    const match = String(name || '').match(/→(\d+)!?$/u);
    return match ? safeCount(match[1], 0) : 0;
  }

  function persistPoll() {
    const settings = store.read('settings');
    settings.reactionLegitPoll = {
      ...(settings.reactionLegitPoll || {}),
      version: 3,
      yesVotes,
      noVotes,
      baselineYesVotes,
      baselineNoVotes,
      totalSelections,
      userVotes: Object.fromEntries(userVotes),
      channelId: CHANNEL_ID,
      counterPrefix: COUNTER_PREFIX,
      counterSuffix: COUNTER_SUFFIX,
      desiredChannelName: desiredCounterName(),
      updatedAt: new Date().toISOString()
    };
    store.write('settings', settings);
  }

  function mergeObservedPanel(oldPanel, channel) {
    if (oldPanel) {
      const oldYes = findComponentByCustomId(oldPanel, 'legit_yes');
      const oldNo = findComponentByCustomId(oldPanel, 'legit_no');
      const parsedYes = Number(oldYes?.label ?? oldYes?.data?.label);
      const parsedNo = Number(oldNo?.label ?? oldNo?.data?.label);

      const observedYes = Number.isFinite(parsedYes)
        ? safeCount(parsedYes, yesVotes)
        : yesVotes;
      const observedNo = Number.isFinite(parsedNo)
        ? safeCount(parsedNo, noVotes)
        : noVotes;

      // Odzyskuje kliknięcia wykonane przez starszą wersję bota, która zmieniała
      // etykiety przycisków, ale nie zapisywała głosów do settings.json.
      const unpersistedSelections =
        Math.max(0, observedYes - yesVotes) +
        Math.max(0, observedNo - noVotes);

      yesVotes = Math.max(yesVotes, observedYes);
      noVotes = Math.max(noVotes, observedNo);
      totalSelections += unpersistedSelections;
    }

    const inferredSelections =
      Math.max(0, yesVotes - baselineYesVotes) +
      Math.max(0, noVotes - baselineNoVotes);

    totalSelections = Math.max(
      totalSelections,
      userVotes.size,
      inferredSelections,
      counterFromChannelName(channel?.name)
    );
  }

  function buildPanel() {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('legit_yes')
        .setEmoji(componentEmoji('yesAnimated'))
        .setLabel(`${yesVotes}`)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('legit_no')
        .setEmoji(componentEmoji('noAnimated'))
        .setLabel(`${noVotes}`)
        .setStyle(ButtonStyle.Secondary)
    );

    return buildV2Panel({
      accentColor: 0xffd100,
      bannerUrl: getBannerUrl('reactionLegit'),
      title: panelTitle('ꜰʟᴀꜱʜ ꜱʜᴏᴘ × ᴄᴢʏ ᴊᴇꜱᴛᴇśᴍʏ ʟᴇɢɪᴛ'),
      description: [
        `> ${EMOJI.yesAnimated} **︲ Jeśli uważasz, że TAK**, zaznacz przycisk poniżej.`,
        `> ${EMOJI.noAnimated} **︲ Jeżeli uważasz, że NIE**, zaznacz drugi przycisk.`,
        '',
        `> ${EMOJI.arrow} **︲ Głos NIE bez dowodu** może skutkować przerwą na 7 dni.`
      ].join('\n'),
      rows: [row],
      footer: panelFooter('© 2026 Flash Shop × Zaznacz Reakcje')
    });
  }

  async function renameCounterChannel(reason = 'synchronizacja głosów') {
    if (renameInFlight) {
      renameQueued = true;
      return false;
    }

    renameInFlight = true;
    const expectedName = desiredCounterName();
    try {
      const channel = await client.channels
        .fetch(CHANNEL_ID, { force: true })
        .catch(() => null);

      if (!channel || typeof channel.setName !== 'function') {
        console.error(`❌ LICZNIK REAKCJI: nie znaleziono kanału ${CHANNEL_ID}.`);
        return false;
      }

      if (channel.name === expectedName) {
        renameRetryAt = 0;
        return true;
      }

      const previousName = channel.name;
      await channel.setName(
        expectedName,
        `Flash Shop: ${reason}; ${totalSelections} zaznaczeń reakcji`
      );
      renameRetryAt = 0;
      console.log(`✅ LICZNIK REAKCJI: ${previousName} → ${expectedName}`);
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
          ? `❌ LICZNIK REAKCJI: bot potrzebuje uprawnienia Zarządzanie kanałami. Ponowna próba za ${Math.ceil(delay / 1000)} s.`
          : `⏳ LICZNIK REAKCJI: ${error?.message || error}. Ponowna próba za ${Math.ceil(delay / 1000)} s.`
      );
      scheduleCounterRename(delay, `${reason} — ponowna próba`);
      return false;
    } finally {
      renameInFlight = false;
      if (renameQueued) {
        renameQueued = false;
        scheduleCounterRename(250, 'najnowszy zapis głosów');
      }
    }
  }

  function scheduleCounterRename(delay = 0, reason = 'zmiana głosu') {
    const wait = Math.max(
      0,
      Number(delay) || 0,
      renameRetryAt - Date.now()
    );

    if (renameTimer) clearTimeout(renameTimer);
    renameTimer = setTimeout(() => {
      renameTimer = null;
      renameCounterChannel(reason).catch(error =>
        console.error('❌ LICZNIK REAKCJI:', error?.stack || error)
      );
    }, wait);
    renameTimer.unref?.();
  }

  async function sendPanel() {
    const channel = await client.channels.fetch(CHANNEL_ID, { force: true });
    if (!channel) return null;

    const oldPanel = await findPanelMessage(channel, { customId: 'legit_yes' });
    mergeObservedPanel(oldPanel, channel);
    persistPoll();

    const message = await upsertPanel(channel, buildPanel(), {
      customId: 'legit_yes',
      componentTextIncludes: 'ᴄᴢʏ ᴊᴇꜱᴛᴇśᴍʏ ʟᴇɢɪᴛ'
    });

    legitMessageId = String(message?.id || '');
    scheduleCounterRename(0, 'start i synchronizacja panelu');
    return message;
  }

  client.once(Events.ClientReady, async () => {
    try {
      await sendPanel();
    } catch (error) {
      console.error('❌ PANEL REAKCJI:', error?.stack || error);
    }

    reconcileInterval = setInterval(() => {
      scheduleCounterRename(0, 'okresowa kontrola nazwy kanału');
    }, 5 * 60 * 1000);
    reconcileInterval.unref?.();
  });

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton?.()) return;
    if (interaction.customId !== 'legit_yes' && interaction.customId !== 'legit_no') return;
    if (interaction.channelId && interaction.channelId !== CHANNEL_ID) return;

    const clickedMessageId = String(interaction.message?.id || '');
    if (legitMessageId && clickedMessageId !== legitMessageId) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Ten panel jest nieaktualny. Użyj najnowszej wiadomości.`,
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }
    if (!legitMessageId) legitMessageId = clickedMessageId;

    const userId = String(interaction.user?.id || '');
    if (!userId) return;

    if (userVotes.has(userId)) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Już oddałeś głos.`,
        flags: MessageFlags.Ephemeral
      }).catch(() => {});
    }

    try {
      // ACK idzie przed jakimkolwiek zapisem na dysk. Nawet ENOSPC nie może
      // już spowodować błędu „Unknown interaction”.
      await interaction.deferUpdate();

      const vote = interaction.customId === 'legit_yes' ? 'yes' : 'no';
      userVotes.set(userId, vote);
      if (vote === 'yes') yesVotes += 1;
      if (vote === 'no') noVotes += 1;
      totalSelections += 1;
      persistPoll();

      const payload = buildPanel();
      await interaction.editReply({ components: payload.components });

      scheduleCounterRename(0, `głos użytkownika ${userId}`);
    } catch (error) {
      console.error('❌ GŁOS REAKCJI:', error?.stack || error);
      if (!interaction.deferred && !interaction.replied) {
        await interaction.reply({
          content: `${EMOJI.noAnimated} Nie udało się zapisać głosu. Spróbuj ponownie.`,
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });

  client.on(Events.GuildChannelUpdate, (oldChannel, newChannel) => {
    if (newChannel?.id !== CHANNEL_ID) return;
    if (newChannel.name !== desiredCounterName()) {
      scheduleCounterRename(250, 'korekta nazwy kanału');
    }
  });
};
