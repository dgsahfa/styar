const {
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const store = require('./dataStore');
const { findPanelMessages, upsertPanel } = require('./panelManager');
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, messageComponentText, panelTitle, panelFooter } = require('./componentsV2');
const { EMOJI: FS_EMOJI, componentEmoji } = require('./emojis');

const CUSTOMER_PANEL_CHANNEL_ID = '1531472721064624174';
const LEGIT_CHANNEL_ID = '1531472720603254803';
const CUSTOMER_MENU_ID = 'flashshop_customer_panel_final';
const LEGIT_PREFIX = '│✅・legitˑcheck→';
const LEGIT_PANEL_STORE_KEY = `${LEGIT_CHANNEL_ID}:legit-instruction`;
const BLUE = 0xffd100;
// Ten sam lekki banner 3:1 jest używany w panelu i w ticketach.
const LEGIT_BANNER_NAME = 'flash-legit-banner-compact.jpg';
const LEGIT_BANNER_PATH = path.join(__dirname, 'assets', LEGIT_BANNER_NAME);
const LEGIT_BANNER_AVAILABLE = fs.existsSync(LEGIT_BANNER_PATH);
const LEGIT_BANNER_FALLBACK_URL = 'https://i.imgur.com/FmWgnrb.jpg';
const LEGIT_BANNER_URL = LEGIT_BANNER_AVAILABLE
  ? `attachment://${LEGIT_BANNER_NAME}`
  : LEGIT_BANNER_FALLBACK_URL;

if (LEGIT_BANNER_AVAILABLE) {
  console.log(`✅ LEGIT BANNER READY: ${LEGIT_BANNER_PATH}`);
} else {
  console.warn(`BANNER ASSET MISSING: ${LEGIT_BANNER_PATH}. Using remote fallback.`);
}

const EMOJI = {
  support: FS_EMOJI.chat,
  money: FS_EMOJI.moneyAnimated,
  list: FS_EMOJI.announcements,
  people: FS_EMOJI.people,
  admin: FS_EMOJI.owner,
  arrow: FS_EMOJI.arrowRightAnimated,
  cart: FS_EMOJI.donation,
  clock: FS_EMOJI.time,
  pin: FS_EMOJI.pin,
  warning: FS_EMOJI.exclamation,
  nitro: FS_EMOJI.boost,
  zap: FS_EMOJI.serverBoost,
  yes: FS_EMOJI.yesAnimated,
  no: FS_EMOJI.noAnimated
};

function isRep(content) {
  return /^\+rep(?:\s|$)/i.test(String(content || '').trim());
}

function amountFrom(content) {
  const matches = [...String(content || '').matchAll(/(\d+(?:[.,]\d{1,2})?)\s*pln\b/gi)];
  const last = matches.length ? matches[matches.length - 1] : null;
  return last ? Number(last[1].replace(',', '.')) || 0 : 0;
}

function descriptionFrom(content) {
  const text = String(content || '')
    .replace(/^\+rep\s*/i, '')
    .replace(/<@!?\d+>/g, '')
    .replace(/\b(?:purchased|exchanged|bought|zakupiono|kupiono)\b/i, '')
    .replace(/(\d+(?:[.,]\d{1,2})?)\s*pln\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || 'Zakup z legit checka';
}

function money(value) {
  return `${Number(value || 0).toFixed(2)} PLN`;
}

function date(value) {
  const ms = new Date(value || 0).getTime();
  return Number.isFinite(ms) && ms > 0 ? `<t:${Math.floor(ms / 1000)}:d>` : 'Brak';
}

function customerPanelPayload() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(CUSTOMER_MENU_ID)
    .setPlaceholder('Wybierz interesującą Cię opcję.')
    .addOptions(
      { label: 'Moje Statystyki', description: 'Ile wydałeś i ile masz transakcji.', value: 'stats', emoji: componentEmoji('moneyAnimated') },
      { label: 'Historia Zakupów', description: 'Twoje ostatnie 5 zakupów.', value: 'history', emoji: componentEmoji('announcements') },
      { label: 'Sprawdź Zaproszenia', description: 'Ile masz zaproszeń.', value: 'invites', emoji: componentEmoji('people') },
      { label: 'Top 5 Klientów', description: 'Ranking najwięcej wydających.', value: 'top5', emoji: componentEmoji('owner') }
    );

  return buildV2Panel({
    accentColor: BLUE,
    bannerUrl: getBannerUrl('customerPanel'),
    title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ᴘᴀɴᴇʟ ᴋʟɪᴇɴᴛᴀ'),
    description: [
      `> ${EMOJI.money} **︲ Jesteś ciekaw** ile wymieniłeś **u nas** swojej __kaski__? Albo **__interesuje Cię__** topka **naszych** __wspaniałych__ klientów?`,
      '',
      `> -# ${EMOJI.arrow} **︲ Wybierz** opcję **którą __jesteś zainteresowany__**, poniżej!`
    ].join('\n'),
    rows: [new ActionRowBuilder().addComponents(menu)],
    footer: panelFooter()
  });
}

function legitPanelPayload({ forceRemoteBanner = false } = {}) {
  const attachBanner = LEGIT_BANNER_AVAILABLE && !forceRemoteBanner;
  const payload = buildV2Panel({
    accentColor: BLUE,
    bannerUrl: attachBanner ? LEGIT_BANNER_URL : LEGIT_BANNER_FALLBACK_URL,
    title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ʟᴇɢɪᴛ ᴄʜᴇᴄᴋ'),
    description: [
      `> ${FS_EMOJI.paint} **︲ Wzór:**`,
      '```text',
      '+rep @exchanger Exchanged [Z CZEGO] to [NA CO] [KWOTA PLN]',
      '```',
      '',
      `> ${FS_EMOJI.question} **︲ Gotowy przykład do skopiowania:**`,
      '```text',
      '+rep @jarek.svx Exchanged LTC to BLIK 200.00 PLN',
      '```'
    ].join('\n'),
    footer: panelFooter()
  });

  if (attachBanner) {
    payload.files = [{
      attachment: LEGIT_BANNER_PATH,
      name: LEGIT_BANNER_NAME
    }];
  }

  return payload;
}

function isCustomerPanelMessage(message, clientId) {
  return message.author?.id === clientId && (
    message.embeds?.some(e => String(e.title || '').toUpperCase().includes('PANEL KLIENTA')) ||
    messageComponentText(message).toUpperCase().includes('ᴘᴀɴᴇʟ ᴋʟɪᴇɴᴛᴀ')
  );
}

function isLegitPanelMessage(message, clientId) {
  if (message.author?.id !== clientId) return false;

  const embedText = (message.embeds || [])
    .map(embed => [
      embed?.title,
      embed?.description,
      embed?.footer?.text,
      embed?.image?.url
    ].filter(Boolean).join('\n'))
    .join('\n');

  const componentText = messageComponentText(message);

  // JSON jest dodatkowym zabezpieczeniem dla surowych komponentów V2,
  // gdy discord.js nie wystawi ich tekstu jako zwykłej właściwości content.
  let rawComponents = '';
  try {
    rawComponents = JSON.stringify(
      (message.components || []).map(component =>
        typeof component?.toJSON === 'function' ? component.toJSON() : component
      )
    );
  } catch {}

  const searchable = `${embedText}\n${componentText}\n${rawComponents}`.toLowerCase();

  return [
    'legit check',
    'ʟᴇɢɪᴛ ᴄʜᴇᴄᴋ',
    '+rep @exchanger',
    '+rep @jarek.svx',
    'sziuV5I',
    'flashshop_legit_check_panel'
  ].some(marker => searchable.includes(String(marker).toLowerCase()));
}

async function resolveCustomerId(message) {
  if (!message.webhookId && !message.author?.bot) return message.author.id;
  const raw = String(message.author?.username || '')
    .replace(/\s*\[.*$/i, '')
    .replace(/\s*[•·-]\s*autolc\s*$/i, '')
    .trim()
    .toLowerCase();
  if (!raw || !message.guild) return null;

  const matchesName = member =>
    [member?.user?.username, member?.user?.globalName, member?.displayName]
      .filter(Boolean)
      .some(name => String(name).toLowerCase() === raw);

  let member = message.guild.members.cache.find(matchesName);
  if (!member && typeof message.guild.members.search === 'function') {
    const results = await message.guild.members
      .search({ query: raw, limit: 10 })
      .catch(() => null);
    member = results?.find?.(matchesName) || null;
  }
  return member?.id || null;
}

module.exports = (client) => {
  // Zabezpieczenie przed przypadkowym podwójnym załadowaniem modułu.
  if (client.__flashshopCustomerPanelLoaded) return;
  client.__flashshopCustomerPanelLoaded = true;

  const repIds = new Set();
  let repMutationVersion = 0;
  let renameTimer = null;
  let pendingCount = 0;
  let panelQueue = Promise.resolve();
  const legitInstructionSourceIds = new Set();
  const knownLegitPanelIds = new Set();

  function rememberTemporaryId(collection, value, ttl = 60_000) {
    const id = String(value || '');
    if (!id) return;
    collection.add(id);
    const timer = setTimeout(() => collection.delete(id), ttl);
    timer.unref?.();
  }

  async function getTextChannel(id) {
    const channel = await client.channels.fetch(id, { force: true });
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function') throw new Error(`Kanał ${id} nie jest tekstowy lub bot go nie widzi.`);
    return channel;
  }

  let customerPanelPromise = null;

  async function publishCustomerPanel(reason = 'system') {
    if (customerPanelPromise) return customerPanelPromise;

    customerPanelPromise = (async () => {
      const channel = await getTextChannel(CUSTOMER_PANEL_CHANNEL_ID);

      const message = await upsertPanel(
        channel,
        customerPanelPayload(),
        {
          panelKey: 'customer-panel',
          customId: CUSTOMER_MENU_ID,
          customIdPrefixes: ['flashshop_customer_panel'],
          componentTextIncludes: 'ᴘᴀɴᴇʟ ᴋʟɪᴇɴᴛᴀ',
          maxScan: 1500
        }
      );

      console.log(
        `✅ PANEL KLIENTA (${reason}): wiadomość=${message.id}, kanał=${CUSTOMER_PANEL_CHANNEL_ID}`
      );

      return message;
    })();

    try {
      return await customerPanelPromise;
    } finally {
      customerPanelPromise = null;
    }
  }

  function getSavedLegitPanelId() {
    try {
      return store.getPanelMessageId(LEGIT_PANEL_STORE_KEY);
    } catch (error) {
      console.warn('⚠️ PANEL LC: nie udało się odczytać ID starego panelu:', error?.message || error);
      return null;
    }
  }

  function rememberLegitPanel(message) {
    const messageId = String(message?.id || '');
    if (!messageId) return;

    rememberTemporaryId(knownLegitPanelIds, messageId);
    try {
      store.setPanelMessageId(LEGIT_PANEL_STORE_KEY, messageId);
    } catch (error) {
      console.warn('⚠️ PANEL LC: nie udało się zapisać ID panelu:', error?.message || error);
    }
  }

  function forgetLegitPanel(messageId) {
    const id = String(messageId || '');
    if (!id || getSavedLegitPanelId() !== id) return;

    try {
      store.deletePanelMessageId(LEGIT_PANEL_STORE_KEY);
    } catch (error) {
      console.warn('⚠️ PANEL LC: nie udało się usunąć starego ID panelu:', error?.message || error);
    }
  }

  async function deleteLegitPanelMessage(message, reason) {
    const messageId = String(message?.id || '');
    if (!messageId || !isLegitPanelMessage(message, client.user?.id)) return false;

    // Usunięcia własnych paneli ignorujemy w liczniku +rep. Zostawiamy ID
    // w secie, ponieważ Discord emituje zarówno MessageDelete, jak i raw.
    rememberTemporaryId(knownLegitPanelIds, messageId);

    try {
      await message.delete();
      forgetLegitPanel(messageId);
      console.log(`🗑️ PANEL LC usunięty (${reason}): ${messageId}`);
      return true;
    } catch (error) {
      console.error(`❌ PANEL LC: nie udało się usunąć ${messageId}:`, error?.message || error);
      return false;
    }
  }

  async function findPreviousLegitPanels(channel) {
    const savedId = getSavedLegitPanelId();

    // Zwykła ścieżka po +rep: jedno pobranie poprzedniego panelu, bez
    // przeszukiwania całej historii kanału.
    if (savedId) {
      const savedPanel = await channel.messages.fetch(savedId).catch(() => null);
      if (savedPanel && isLegitPanelMessage(savedPanel, client.user?.id)) {
        return [savedPanel];
      }

      forgetLegitPanel(savedId);
    }

    // Po pierwszym wdrożeniu nie ma jeszcze zapisanego ID. Wtedy szukamy
    // wyłącznie w ostatnich 100 wiadomościach i sprzątamy stare panele bota.
    const batch = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    if (!batch?.size) return [];

    const panels = [];
    for (const message of batch.values()) {
      if (isLegitPanelMessage(message, client.user?.id)) {
        panels.push(message);
      }
    }

    return panels;
  }

  async function replaceLegitPanel(reason) {
    panelQueue = panelQueue.then(async () => {
      const channel = await getTextChannel(LEGIT_CHANNEL_ID);

      // Najpierw usuwamy wszystkie stare panele. Dzięki temu panel wysłany
      // po +rep zawsze jest ostatnią wiadomością na kanale i nie powstają kopie.
      const candidates = new Map();

      const foundByManager = await findPanelMessages(channel, {
        componentTextIncludesAny: [
          'ғʟᴀѕʜ sʜᴏᴘ × ʟᴇɢɪᴛ ᴄʜᴇᴄᴋ',
          '+rep @jarek.svx',
          '+rep @exchanger'
        ],
        embedTitleIncludesAny: ['LEGIT CHECK'],
        maxScan: 1500
      }).catch(() => []);

      for (const message of foundByManager) candidates.set(message.id, message);

      let before;
      let scanned = 0;
      while (scanned < 1500) {
        const batch = await channel.messages.fetch({
          limit: 100,
          ...(before ? { before } : {})
        });

        if (!batch.size) break;
        scanned += batch.size;

        for (const message of batch.values()) {
          if (isLegitPanelMessage(message, client.user.id)) {
            candidates.set(message.id, message);
          }
        }

        before = batch.last()?.id;
        if (batch.size < 100) break;
      }

      let removed = 0;
      for (const oldPanel of candidates.values()) {
        if (await deleteLegitPanelMessage(oldPanel, reason)) {
          removed += 1;
        }
      }

      const sent = await sendLegitPanel(channel);
      rememberLegitPanel(sent);
      console.log(
        `✅ PANEL LC odświeżony (${reason}): ${sent.id}; usunięto starych paneli: ${removed}`
      );
    }).catch(err => console.error('❌ PANEL LC:', err?.stack || err));

    return panelQueue;
  }

  async function sendLegitPanel(channel) {
    try {
      return await channel.send(legitPanelPayload());
    } catch (attachmentError) {
      // Tekst instrukcji ma zostać wysłany również wtedy, gdy hosting nie
      // udostępnił lokalnego pliku albo Discord odrzucił sam załącznik.
      if (!LEGIT_BANNER_AVAILABLE) throw attachmentError;

      console.warn(
        'LEGIT BANNER ATTACHMENT FAILED: retrying with remote fallback.',
        attachmentError?.message || attachmentError
      );
      return channel.send(legitPanelPayload({ forceRemoteBanner: true }));
    }
  }

  // Po prawdziwym +rep wysyłamy świeżą instrukcję bez skanowania historii.
  // Panel Components V2 nie ma zwykłego contentu zaczynającego się od +rep,
  // więc nie uruchomi ponownie licznika ani automatycznego zamykania ticketa.
  function queueLegitInstructions(channel, sourceMessageId, attempt = 0) {
    const sourceId = String(sourceMessageId || '');
    if (!sourceId || legitInstructionSourceIds.has(sourceId)) {
      return Promise.resolve(null);
    }

    rememberTemporaryId(legitInstructionSourceIds, sourceId, 10 * 60_000);
    panelQueue = panelQueue.then(async () => {
      if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
        legitInstructionSourceIds.delete(sourceId);
        return null;
      }

      // Najpierw wysyłamy i zapisujemy nowy panel. Jeżeli Discord chwilowo
      // odrzuci załącznik, poprzednia instrukcja nadal zostaje na kanale.
      const previousPanels = await findPreviousLegitPanels(channel);
      const sent = await sendLegitPanel(channel);
      rememberLegitPanel(sent);
      let removed = 0;
      for (const previousPanel of previousPanels) {
        if (await deleteLegitPanelMessage(previousPanel, `+rep ${sourceId}`)) {
          removed += 1;
        }
      }
      console.log(`✅ PANEL LC po +rep ${sourceId}: ${sent.id}; usunięto starych paneli: ${removed}`);
      return sent;
    }).catch(error => {
      legitInstructionSourceIds.delete(sourceId);
      console.error(`❌ PANEL LC po +rep ${sourceId}:`, error?.stack || error);

      if (attempt < 2) {
        const delay = attempt === 0 ? 2000 : 5000;
        const timer = setTimeout(() => {
          void queueLegitInstructions(channel, sourceId, attempt + 1);
        }, delay);
        timer.unref?.();
      }

      return null;
    });

    return panelQueue;
  }

  let renameInFlight = false;
  let renameRetryAt = 0;
  let renameReconcileInterval = null;
  let recountTimer = null;
  let recountQueue = Promise.resolve();
  let renameRequestedWhileBusy = false;
  let renameDueAt = 0;
  let lastRequestedReason = 'zmiana licznika';
  let recentRepReconcileInterval = null;
  let recentRepReconcileInFlight = false;

  function desiredLegitChannelName(count = repIds.size) {
    return `${LEGIT_PREFIX}${Math.max(0, Number(count) || 0)}`;
  }

  function retryAfterMs(error) {
    const raw =
      error?.retry_after ??
      error?.rawError?.retry_after ??
      error?.data?.retry_after ??
      error?.retryAfter ??
      0;

    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value > 1000 ? Math.ceil(value) : Math.ceil(value * 1000);
  }

  function saveDesiredLegitCount(count) {
    const safeCount = Math.max(0, Number(count) || 0);
    const settings = store.read('settings');
    const desiredName = desiredLegitChannelName(safeCount);

    if (
      Number(settings.legitCount || 0) === safeCount &&
      settings.legitCounterChannelId === LEGIT_CHANNEL_ID &&
      settings.legitCounterChannelPrefix === LEGIT_PREFIX &&
      settings.legitCounterDesiredName === desiredName
    ) {
      return safeCount;
    }

    settings.legitCount = safeCount;
    settings.legitCounterChannelId = LEGIT_CHANNEL_ID;
    settings.legitCounterChannelPrefix = LEGIT_PREFIX;
    settings.legitCounterDesiredName = desiredName;
    store.write('settings', settings);
    return safeCount;
  }

  /**
   * Wysyła PATCH bezpośrednio do endpointu kanału. Discord.js potrafi trzymać
   * setName() w wewnętrznej kolejce aż do końca rate limitu, przez co log
   * zatrzymuje się na strzałce. Bezpośredni PATCH od razu zwraca 429 i dokładny
   * retry_after, więc bot może zaplanować następną próbę bez blokowania handlerów.
   */
  async function patchLegitChannelName(name, reason) {
    const token = process.env.TOKEN || process.env.BOT_TOKEN || process.env.DISCORD_TOKEN;

    if (typeof fetch !== 'function' || !token) {
      const channel = await client.channels.fetch(LEGIT_CHANNEL_ID, { force: true });
      return channel.setName(name, reason);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    try {
      const response = await fetch(`https://discord.com/api/v10/channels/${LEGIT_CHANNEL_ID}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${token}`,
          'Content-Type': 'application/json',
          'X-Audit-Log-Reason': encodeURIComponent(String(reason || 'Aktualizacja licznika +rep').slice(0, 450))
        },
        body: JSON.stringify({ name }),
        signal: controller.signal
      });

      const text = await response.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch {}

      if (response.status === 429) {
        const error = new Error(`Discord rate limit: ${data?.message || 'Too Many Requests'}`);
        error.code = 429;
        error.retry_after = data?.retry_after || response.headers.get('retry-after') || 1;
        throw error;
      }

      if (!response.ok) {
        const error = new Error(`Discord API ${response.status}: ${data?.message || text || response.statusText}`);
        error.code = data?.code || response.status;
        error.rawError = data;
        throw error;
      }

      // Surowy fetch omija mechanizm discord.js, więc jego cache nadal miał
      // poprzednią nazwę. Reconciler widział przez to fałszywą różnicę i co
      // 10 sekund ponawiał PATCH, aż wpadał w rate limit. Aktualizujemy cache
      // od razu po potwierdzonej odpowiedzi Discorda.
      const cachedChannel = client.channels.cache.get(LEGIT_CHANNEL_ID);
      if (cachedChannel) {
        if (typeof cachedChannel._patch === 'function') {
          cachedChannel._patch({ name: data?.name || name });
        } else {
          cachedChannel.name = data?.name || name;
        }
      }

      return data;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Utrzymuje tylko jeden timer. Nowy +rep lub usunięcie nie przesuwa istniejącej
   * wcześniejszej próby na później; aktualizuje wyłącznie pendingCount.
   */
  function scheduleRename(count = repIds.size, delay = 0, reason = 'zmiana licznika') {
    pendingCount = saveDesiredLegitCount(count);
    lastRequestedReason = reason;

    const waitForRateLimit = Math.max(0, renameRetryAt - Date.now());
    const actualDelay = Math.max(0, Number(delay) || 0, waitForRateLimit);
    const dueAt = Date.now() + actualDelay;

    if (renameTimer && renameDueAt <= dueAt) {
      return;
    }

    if (renameTimer) clearTimeout(renameTimer);
    renameDueAt = dueAt;

    if (waitForRateLimit > 0) {
      console.log(
        `⏳ LICZNIK LC: Discord blokuje zmianę jeszcze ${Math.ceil(waitForRateLimit / 1000)} s; ` +
        `zapamiętano ${desiredLegitChannelName(pendingCount)}.`
      );
    }

    renameTimer = setTimeout(() => {
      renameTimer = null;
      renameDueAt = 0;
      renameCounter(pendingCount, lastRequestedReason).catch(error =>
        console.error('❌ LICZNIK LC:', error?.stack || error)
      );
    }, actualDelay);
  }

  async function recountLegitMessages(reason = 'ponowne przeliczenie') {
    recountQueue = recountQueue.then(async () => {
      const mutationVersionAtStart = repMutationVersion;
      const channel = await getTextChannel(LEGIT_CHANNEL_ID);
      const freshIds = new Set();
      let before;
      let scanned = 0;

      while (true) {
        const batch = await channel.messages.fetch({
          limit: 100,
          ...(before ? { before } : {})
        });

        if (!batch.size) break;
        scanned += batch.size;

        for (const message of batch.values()) {
          if (isRep(message.content)) freshIds.add(message.id);
        }

        before = batch.last()?.id;
        if (batch.size < 100) break;
      }

      if (repMutationVersion !== mutationVersionAtStart) {
        console.log(`🔄 LICZNIK LC (${reason}): stan zmienił się podczas skanu; ponawiam bez nadpisywania.`);
        scheduleLegitRecount(`${reason} — ponowienie po zmianie`, 250);
        return repIds.size;
      }

      repIds.clear();
      for (const id of freshIds) repIds.add(id);

      const count = repIds.size;
      console.log(`🔢 LICZNIK LC (${reason}): znaleziono ${count} wiadomości +rep; sprawdzono ${scanned}.`);
      scheduleRename(count, 0, reason);
      return count;
    }).catch(error => {
      console.error(`❌ PRZELICZANIE LC (${reason}):`, error?.stack || error);
      return repIds.size;
    });

    return recountQueue;
  }

  function scheduleLegitRecount(reason = 'zmiana na kanale LC', delay = 1200) {
    clearTimeout(recountTimer);
    recountTimer = setTimeout(() => {
      recountTimer = null;
      recountLegitMessages(reason).catch(() => {});
    }, Math.max(0, Number(delay) || 0));
  }

  async function renameCounter(count, reason = 'synchronizacja') {
    pendingCount = saveDesiredLegitCount(count);

    if (renameInFlight) {
      renameRequestedWhileBusy = true;
      return false;
    }

    renameInFlight = true;
    const requestedCount = pendingCount;
    const expectedName = desiredLegitChannelName(requestedCount);

    try {
      const cached = client.channels.cache.get(LEGIT_CHANNEL_ID);
      const currentName = cached?.name || 'nieznana';

      if (currentName === expectedName) {
        renameRetryAt = 0;
        console.log(`✅ LICZNIK LC zgodny: ${expectedName}`);
        return true;
      }

      console.log(`⚡ LICZNIK LC NATYCHMIAST: ${currentName} → ${expectedName} (${reason})`);

      const updated = await patchLegitChannelName(
        expectedName,
        `Flash Shop: ${reason}; ${requestedCount} wiadomości +rep`
      );

      const confirmedName = updated?.name || expectedName;
      if (confirmedName !== expectedName) {
        throw new Error(`Discord zwrócił nazwę ${confirmedName}, oczekiwano ${expectedName}`);
      }

      renameRetryAt = 0;
      console.log(`✅ LICZNIK LC ZMIENIONY: ${currentName} → ${expectedName}`);
      return true;
    } catch (error) {
      const missingPermission = error?.code === 50013 || error?.rawError?.code === 50013;
      const limitedFor = retryAfterMs(error);
      const delay = missingPermission
        ? 5 * 60 * 1000
        : limitedFor > 0
          ? limitedFor + 250
          : 3000;

      renameRetryAt = Date.now() + delay;

      if (missingPermission) {
        console.error(
          `❌ LICZNIK LC: brak uprawnienia „Zarządzanie kanałami” dla <#${LEGIT_CHANNEL_ID}>. ` +
          `Ponowna próba za ${Math.ceil(delay / 1000)} s.`
        );
      } else if (error?.code === 429 || limitedFor > 0) {
        console.warn(
          `⏳ LICZNIK LC RATE LIMIT: ${desiredLegitChannelName(pendingCount)} za ` +
          `${Math.ceil(delay / 1000)} s. Najnowsza liczba nie zostanie zgubiona.`
        );
      } else {
        console.warn(
          `⚠️ LICZNIK LC: ${error?.message || error}. Ponowna próba za ${Math.ceil(delay / 1000)} s.`
        );
      }

      scheduleRename(pendingCount, delay, `${reason} — retry`);
      return false;
    } finally {
      renameInFlight = false;

      if (renameRequestedWhileBusy || pendingCount !== requestedCount) {
        renameRequestedWhileBusy = false;
        scheduleRename(pendingCount, 0, `${reason} — najnowszy stan`);
      }
    }
  }

  function startRenameReconciler() {
    if (renameReconcileInterval) return;

    renameReconcileInterval = setInterval(() => {
      const expectedName = desiredLegitChannelName(repIds.size);
      const currentName = client.channels.cache.get(LEGIT_CHANNEL_ID)?.name;

      if (currentName !== expectedName) {
        scheduleRename(repIds.size, 0, 'kontrola nazwy kanału');
      }
    }, 10 * 1000);
    renameReconcileInterval.unref?.();
  }

  async function importRep(message, source) {
    const userId = await resolveCustomerId(message);
    if (!userId) return { created: false, reason: 'customer_not_found' };
    return store.importLegitTransaction({
      messageId: message.id,
      userId,
      amount: amountFrom(message.content),
      description: descriptionFrom(message.content),
      channelId: message.channelId,
      createdAt: message.createdAt?.toISOString?.() || new Date().toISOString(),
      source
    });
  }

  function handleRepCreate(message, source = 'legit_live', { publishPanel = true } = {}) {
    const channelId = String(message?.channelId || message?.channel?.id || '');
    const messageId = String(message?.id || '');
    if (channelId !== LEGIT_CHANNEL_ID || !messageId || !isRep(message?.content)) {
      return false;
    }

    const wasKnown = repIds.has(messageId);
    repIds.add(messageId);

    if (!wasKnown) {
      repMutationVersion += 1;
      console.log(`➕ WYKRYTO +REP ${messageId} (${source}); licznik w pamięci: ${repIds.size}.`);
      try {
        scheduleRename(repIds.size, 0, `nowy +rep ${messageId}`);
      } catch (error) {
        // Nawet błąd zapisu danych (np. ENOSPC) nie może zablokować wysłania
        // nowej instrukcji legit. Okresowy recovery ponowi synchronizację licznika.
        console.error(`❌ LICZNIK +REP ${messageId}:`, error?.stack || error);
      }
      void importRep(message, source).catch(error => {
        console.error(`❌ IMPORT +REP ${messageId}:`, error?.stack || error);
      });
    }

    if (publishPanel && !message?.author?.bot && !message?.webhookId && message?.channel) {
      try {
        void queueLegitInstructions(message.channel, messageId);
      } catch (error) {
        console.error(`❌ PANEL LC po +rep ${messageId}:`, error?.stack || error);
      }
    }

    return !wasKnown;
  }

  async function reconcileRecentRepMessages(reason = 'okresowa kontrola') {
    if (recentRepReconcileInFlight) return 0;
    recentRepReconcileInFlight = true;

    try {
      const channel = await getTextChannel(LEGIT_CHANNEL_ID);
      const batch = await channel.messages.fetch({ limit: 100 });
      const missing = [...batch.values()]
        .filter(message => isRep(message.content) && !repIds.has(String(message.id || '')))
        .reverse();

      for (const message of missing) {
        handleRepCreate(message, 'legit_reconcile', { publishPanel: false });
      }

      const newestHumanRep = [...missing]
        .reverse()
        .find(message => !message.author?.bot && !message.webhookId);

      if (newestHumanRep) {
        void queueLegitInstructions(channel, newestHumanRep.id);
      }

      if (missing.length) {
        console.log(`✅ LC RECOVERY (${reason}): odzyskano ${missing.length} pominiętych wiadomości +rep.`);
      }

      return missing.length;
    } catch (error) {
      console.error(`❌ LC RECOVERY (${reason}):`, error?.stack || error);
      return 0;
    } finally {
      recentRepReconcileInFlight = false;
    }
  }

  function startRecentRepReconciler() {
    if (recentRepReconcileInterval) return;

    recentRepReconcileInterval = setInterval(() => {
      void reconcileRecentRepMessages('timer 30 s');
    }, 30_000);
    recentRepReconcileInterval.unref?.();
  }

  async function fullSync() {
    const channel = await getTextChannel(LEGIT_CHANNEL_ID);
    repIds.clear();
    let before;
    let scanned = 0;
    let imported = 0;
    while (true) {
      const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
      if (!batch.size) break;
      scanned += batch.size;
      for (const msg of batch.values()) {
        if (!isRep(msg.content)) continue;
        repIds.add(msg.id);
        const result = await importRep(msg, 'legit_history');
        if (result?.created) imported += 1;
      }
      before = batch.last()?.id;
      if (batch.size < 100) break;
    }
    // Odbudowa gwarantuje, że stare +rep pojawią się w statystykach także
    // wtedy, gdy transakcje były już zapisane, ale customers.json był pusty.
    store.rebuildCustomersFromTransactions();
    pendingCount = repIds.size;
    await renameCounter(pendingCount, 'pełna synchronizacja historii');
    console.log(`✅ LC SYNC: ${pendingCount} wiadomości +rep, dodano ${imported} starych wpisów (sprawdzono ${scanned})`);
  }

  async function responseFor(interaction) {
    const choice = interaction.values?.[0];
    const base = title => new EmbedBuilder().setColor(BLUE).setTitle(title).setFooter({ text: '© 2026 Flash Shop' });
    if (choice === 'stats') {
      const c = store.getCustomer(interaction.user.id);
      return { embeds: [base(`${EMOJI.money} Moje Statystyki`).setDescription(`${EMOJI.money} **Wydano:** ${money(c.spent)}\n${EMOJI.cart} **Transakcje:** ${c.transactions || 0}\n${EMOJI.clock} **Pierwszy zakup:** ${date(c.firstPurchaseAt)}\n${EMOJI.pin} **Ostatni zakup:** ${date(c.lastPurchaseAt)}`)] };
    }
    if (choice === 'history') {
      const txs = store.read('transactions')
        .filter(t => t.userId === interaction.user.id && t.status === 'confirmed')
        .sort((a, b) => new Date(b.confirmedAt || 0) - new Date(a.confirmedAt || 0))
        .slice(0, 5);
      return { embeds: [base(`${EMOJI.list} Historia Zakupów`).setDescription(txs.length ? txs.map((t,i)=>`${EMOJI.arrow} **${i+1}. ${t.description || 'Zakup'}**\n${EMOJI.money} ${money(t.amount)} • ${EMOJI.clock} ${date(t.confirmedAt || t.createdAt)}`).join('\n\n') : `${EMOJI.warning} Brak zapisanych zakupów.`)] };
    }
    if (choice === 'invites') {
      const n = interaction.guild ? store.getInviteCount(interaction.guild.id, interaction.user.id) : 0;
      return { embeds: [base(`${EMOJI.people} Zaproszenia`).setDescription(`${EMOJI.people} Masz **${n}** skutecznych zaproszeń.`)] };
    }
    if (choice === 'top5') {
      const top = Object.values(store.read('customers')).sort((a,b)=>Number(b.spent||0)-Number(a.spent||0)).slice(0,5);
      return { embeds: [base(`${EMOJI.admin} Top 5 Klientów`).setDescription(top.length ? top.map((c,i)=>`${EMOJI.arrow} **${i+1}.** <@${c.userId}> — ${EMOJI.money} **${money(c.spent)}**, ${c.transactions || 0} trans.`).join('\n') : `${EMOJI.warning} Brak danych.`)] };
    }
    return { content: `${FS_EMOJI.noAnimated} Nie rozpoznano opcji.` };
  }

  client.once(Events.ClientReady, async () => {
    console.log('🚀 Uruchamianie wspólnego systemu Panel Klienta + LC...');
    // Najpierw synchronizujemy +rep. Publikacja pozostałych paneli nie może
    // opóźniać poprawienia licznika po restarcie lub reconnectcie hostingu.
    await fullSync().catch(err => console.error('❌ LC SYNC START:', err?.stack || err));
    startRenameReconciler();
    startRecentRepReconciler();
    await Promise.allSettled([
      publishCustomerPanel('start'),
      replaceLegitPanel('start')
    ]);
  });

  client.on('shardResume', shardId => {
    console.log(`🔄 LC RECOVERY: shard ${shardId} połączył się ponownie.`);
    const timer = setTimeout(() => {
      void reconcileRecentRepMessages(`shardResume ${shardId}`);
    }, 1000);
    timer.unref?.();
  });

  // Ten moduł jest ładowany jako pierwszy w index.js. Używamy zwykłego
  // client.on, ponieważ jest obsługiwany przez każdą wersję klienta discord.js.
  // Wcześniejsze prependListener mogło nie zarejestrować obsługi na części
  // środowisk, przez co Discord pokazywał „Aplikacja nie reaguje”.
  const handleCustomerPanelInteraction = async interaction => {
    const isPanelCommand =
      interaction.isChatInputCommand?.() &&
      interaction.commandName === 'panelklienta';

    const customId = String(interaction.customId || '');
    const messageHasCustomerPanelTitle =
      interaction.message?.embeds?.some(embed =>
        String(embed?.title || '')
          .toUpperCase()
          .includes('PANEL KLIENTA')
      );

    const isPanelMenu =
      interaction.isStringSelectMenu?.() &&
      (
        customId === CUSTOMER_MENU_ID ||
        customId.startsWith('flashshop_customer_panel') ||
        (
          interaction.channelId === CUSTOMER_PANEL_CHANNEL_ID &&
          messageHasCustomerPanelTitle
        )
      );

    if (!isPanelCommand && !isPanelMenu) return;

    try {
      // Najpierw potwierdzamy interakcję, dopiero potem czytamy pliki i
      // przeszukujemy historię kanału. Zapobiega to timeoutowi po 3 sekundach.
      if (!interaction.deferred && !interaction.replied) {
        await interaction.deferReply({ flags: 64 });
      }

      if (isPanelCommand) {
        const message = await publishCustomerPanel(
          `/panelklienta przez ${interaction.user.id}`
        );

        return interaction.editReply({
          content: [
            `${FS_EMOJI.yesAnimated} Panel Klienta został wysłany lub zaktualizowany na <#${CUSTOMER_PANEL_CHANNEL_ID}>.`,
            `ID wiadomości: \`${message.id}\``
          ].join('\n')
        });
      }

      const payload = await responseFor(interaction);
      return interaction.editReply(payload);
    } catch (error) {
      console.error(
        isPanelCommand ? '❌ /panelklienta ERROR:' : '❌ PANEL INTERACTION:',
        error?.stack || error
      );

      const content = isPanelCommand
        ? `${FS_EMOJI.noAnimated} Nie udało się zaktualizować Panelu Klienta na <#${CUSTOMER_PANEL_CHANNEL_ID}>: ${String(error?.message || error).slice(0, 500)}`
        : `${FS_EMOJI.noAnimated} Nie udało się odczytać danych Panelu Klienta: ${String(error?.message || error).slice(0, 300)}`;

      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content }).catch(() => {});
      }

      return interaction.reply({ content, flags: 64 }).catch(() => {});
    }
  };

  client.on(Events.InteractionCreate, handleCustomerPanelInteraction);
  console.log('✅ Obsługa interakcji Panelu Klienta została zarejestrowana.');

  // Najważniejsze: licznik aktualizujemy PRZED importem danych i odświeżaniem
  // paneli. Operacje na panelach nie mogą już opóźniać zmiany nazwy kanału.
  client.on(Events.MessageCreate, message => {
    if (String(message?.channelId || message?.channel?.id || '') !== LEGIT_CHANNEL_ID) return;

    Promise.resolve(
      !message?.content && typeof message?.fetch === 'function'
        ? message.fetch().catch(() => message)
        : message
    )
      .then(resolvedMessage => handleRepCreate(resolvedMessage, 'legit_live'))
      .catch(error => console.error('❌ MESSAGE CREATE LC:', error?.stack || error));
  });

  client.on(Events.MessageDelete, message => {
    if (message.channelId !== LEGIT_CHANNEL_ID) return;

    if (knownLegitPanelIds.has(String(message.id))) {
      forgetLegitPanel(message.id);
      return;
    }

    legitInstructionSourceIds.delete(message.id);
    const known = repIds.delete(message.id);
    if (known) repMutationVersion += 1;
    const removed = store.removeLegitTransactionByMessageId(message.id).removed;
    const lookedLikeRep = isRep(message.content);

    if (known || removed || lookedLikeRep) {
      console.log(`➖ USUNIĘTO +REP ${message.id}; licznik w pamięci: ${repIds.size}.`);
      scheduleRename(repIds.size, 0, `usunięcie +rep ${message.id}`);
    } else {
      // Przy partialu treść może być pusta. Krótkie przeliczenie rozstrzygnie,
      // czy usunięta wiadomość była +rep.
      scheduleLegitRecount(`usunięcie nieznanej wiadomości ${message.id}`, 250);
    }
  });

  client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
    if (newMessage.channelId !== LEGIT_CHANNEL_ID) return;

    Promise.resolve(newMessage.partial ? newMessage.fetch().catch(() => newMessage) : newMessage)
      .then(async resolvedMessage => {
        const before = repIds.has(resolvedMessage.id) || isRep(oldMessage.content);
        const after = isRep(resolvedMessage.content);

        if (before && !after) {
          if (repIds.delete(resolvedMessage.id)) repMutationVersion += 1;
          store.removeLegitTransactionByMessageId(resolvedMessage.id);
          scheduleRename(repIds.size, 0, `edycja usunęła +rep ${resolvedMessage.id}`);
          scheduleLegitRecount(`kontrola po edycji ${resolvedMessage.id}`, 1200);
          publishCustomerPanel(`edycja usunęła +rep ${resolvedMessage.id}`).catch(() => {});
        } else if (!before && after) {
          repIds.add(resolvedMessage.id);
          repMutationVersion += 1;
          scheduleRename(repIds.size, 0, `edycja dodała +rep ${resolvedMessage.id}`);
          scheduleLegitRecount(`kontrola po edycji ${resolvedMessage.id}`, 1200);
          importRep(resolvedMessage, 'legit_update').catch(() => {});
          if (!resolvedMessage.author?.bot && !resolvedMessage.webhookId) {
            void queueLegitInstructions(resolvedMessage.channel, resolvedMessage.id);
          }
        } else if (after) {
          store.updateLegitTransactionByMessageId(resolvedMessage.id, {
            amount: amountFrom(resolvedMessage.content),
            description: descriptionFrom(resolvedMessage.content),
            content: resolvedMessage.content
          });
        }
      })
      .catch(error => console.error('❌ MESSAGE UPDATE LC:', error?.stack || error));
  });

  client.on(Events.MessageBulkDelete, messages => {
    let changed = false;

    for (const message of messages.values()) {
      if (message.channelId !== LEGIT_CHANNEL_ID) continue;
      if (repIds.delete(message.id)) {
        repMutationVersion += 1;
        changed = true;
      }
      if (store.removeLegitTransactionByMessageId(message.id).removed) changed = true;
    }

    if (changed) {
      console.log(`➖ ZBIORCZO USUNIĘTO +REP; licznik w pamięci: ${repIds.size}.`);
      scheduleRename(repIds.size, 0, 'zbiorcze usunięcie +rep');
      scheduleLegitRecount('kontrola po zbiorczym usunięciu +rep', 1200);
      publishCustomerPanel('zbiorcze usunięcie +rep').catch(() => {});
    } else {
      scheduleLegitRecount('zbiorcze usunięcie nieznanych wiadomości', 250);
    }
  });

  // Dodatkowy surowy handler Gateway jest fallbackiem tylko dla usuwania.
  // CREATE/UPDATE obsługuje wyłącznie discord.js, żeby raw nie wyprzedzał
  // MessageCreate i nie pomijał panelu wysyłanego po +rep.
  client.on('raw', packet => {
    const data = packet?.d || {};
    if (String(data.channel_id || '') !== LEGIT_CHANNEL_ID) return;

    if (packet.t === 'MESSAGE_CREATE') {
      if (!isRep(data.content)) return;

      void (async () => {
        const channel = client.channels.cache.get(LEGIT_CHANNEL_ID) ||
          await client.channels.fetch(LEGIT_CHANNEL_ID, { force: true });

        handleRepCreate({
          id: String(data.id || ''),
          channelId: LEGIT_CHANNEL_ID,
          channel,
          guild: channel?.guild || null,
          content: String(data.content || ''),
          author: data.author || {},
          webhookId: data.webhook_id || null,
          createdAt: data.timestamp ? new Date(data.timestamp) : new Date()
        }, 'legit_raw');
      })().catch(error => {
        console.error('❌ RAW MESSAGE CREATE LC:', error?.stack || error);
      });
      return;
    }

    if (packet.t === 'MESSAGE_DELETE') {
      const id = String(data.id || '');
      if (knownLegitPanelIds.has(id)) {
        forgetLegitPanel(id);
        return;
      }

      legitInstructionSourceIds.delete(id);
      if (id && repIds.delete(id)) {
        repMutationVersion += 1;
        store.removeLegitTransactionByMessageId(id);
        console.log(`⚡ RAW DELETE +REP ${id}; licznik: ${repIds.size}.`);
        scheduleRename(repIds.size, 0, `RAW usunięcie +rep ${id}`);
      } else {
        scheduleLegitRecount(`RAW usunięcie ${id || 'bez ID'}`, 250);
      }
      return;
    }

    if (packet.t === 'MESSAGE_DELETE_BULK') {
      let changed = false;
      for (const id of data.ids || []) {
        if (knownLegitPanelIds.has(String(id))) {
          forgetLegitPanel(id);
          continue;
        }

        if (repIds.delete(String(id))) {
          repMutationVersion += 1;
          changed = true;
        }
        if (store.removeLegitTransactionByMessageId(String(id)).removed) changed = true;
      }
      if (changed) {
        scheduleRename(repIds.size, 0, 'RAW zbiorcze usunięcie +rep');
      } else {
        scheduleLegitRecount('RAW zbiorcze usunięcie', 250);
      }
      return;
    }

  });

  client.on(Events.GuildChannelUpdate, (oldChannel, newChannel) => {
    if (newChannel?.id !== LEGIT_CHANNEL_ID) return;
    const expectedName = desiredLegitChannelName(repIds.size);
    if (newChannel.name !== expectedName) {
      scheduleRename(repIds.size, 100, 'korekta po zmianie nazwy kanału');
    }
  });

};
