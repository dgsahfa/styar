const {
  EmbedBuilder,
  StringSelectMenuBuilder,
  ActionRowBuilder,
  Events,
  ChannelType,
  PermissionsBitField,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  LabelBuilder,
  StringSelectMenuOptionBuilder
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { findPanelMessages, upsertPanel } = require("./panelManager");
const store = require("./dataStore");
const { getBannerUrl, withBanner } = require('./flashBranding');
const { buildV2Panel, messageComponentText, panelTitle, panelFooter } = require('./componentsV2');

module.exports = (client) => {

  if (client.__flashshopTicketsLoaded) return;
  client.__flashshopTicketsLoaded = true;

  // =========================================
  // CONFIG
  // =========================================
  const PANEL_CHANNEL_ID = "1531472721064624172";
  const REALIZATOR_ROLE_ID = "1531472719504478227";
  const CLIENT_ROLE_ID = "1531472719504478225";
  const BLACKLIST_ROLE_ID = "1531813456557244667";
  // Kanał, na którym klient ma wystawić legit checka / dostać ping
  const LEGIT_CHECK_CHANNEL_ID = "1531472720603254803";
  // Kanał z reakcjami / stary kanał legit-check, zostawiony jako fallback do pinga
  const REACTION_LEGIT_CHANNEL_ID = "1531472721064624168";
  const OPINIE_CHANNEL_ID = "1531472721064624169";
  const CATEGORY_CLAIMED_ID = "1531472720192082070";
  const CATEGORY_UNCLAIMED_ID = "1531472720192082071";


  // UZUPEŁNIJ SWOJE DANE PŁATNOŚCI
  const PAYMENT = {
    blik: {
      number: "780 130 528",
      receiver: "Odbiorca kolega",
      title: "oddaje (sam wybierz do adekwatnego do kwoty)"
    }
  };

  // Możesz nadpisać bannery zewnętrznym URL-em przez zmienne środowiskowe.
  const BANNER_TICKET_URL = process.env.BANNER_TICKET_URL || getBannerUrl('tickets');
  // Banery dla wiadomości wymagających własnej grafiki.
  // Components V2 wymaga bezpośredniego adresu pliku obrazu, a nie strony albumu Imgur.
  // Banery 3:1 zostały przygotowane w proporcji bezpiecznej dla Media Gallery.
  // Wysyłamy je jako załączniki, więc Discord nie kadruje boków z Imgura.
  const localBanner = (filename, fallbackUrl) => {
    const file = path.join(__dirname, 'assets', filename);
    const available = fs.existsSync(file);

    if (!available) {
      console.warn(`BANNER ASSET MISSING: ${file}. Using remote fallback.`);
    }

    return {
      url: available ? `attachment://${filename}` : fallbackUrl,
      file: available ? file : null
    };
  };
  // Lekkie, przycięte pliki 3:1. Dzięki temu Media Gallery nie dodaje
  // rozmytych pasów, a Discord nie musi wysyłać ciężkiej grafiki po kliknięciu.
  const BANNER_LEGIT = localBanner('flash-legit-banner-compact.jpg', 'https://i.imgur.com/FmWgnrb.jpg');
  const BANNER_CLAIM = localBanner('flash-claim-banner-compact.jpg', 'https://i.imgur.com/hJcfVZ5.jpg');
  const BANNER_BUY = localBanner('flash-buy-banner-compact.jpg', 'https://i.imgur.com/sy41Ila.jpg');
  const BANNER_HELP = localBanner('flash-help-banner-compact.jpg', 'https://i.imgur.com/Dw8AMht.jpg');

  // =========================================
  // COLOR
  // =========================================
  const EMBED_COLOR = 0xffd100;

  // =========================================
  // TEMP DATA
  // =========================================
  const exchangeData = new Map();
  const claimedTickets = new Map();
  const pendingTicketInitializations = new Map();

  function initializeTicketChannelInBackground(channel, createMessages) {
    if (!channel?.id || pendingTicketInitializations.has(channel.id)) return;

    const task = Promise.resolve()
      .then(createMessages)
      .catch(error => {
        console.error(`TICKET INIT ERROR ${channel.id}:`, error);
      })
      .finally(() => {
        pendingTicketInitializations.delete(channel.id);
      });

    pendingTicketInitializations.set(channel.id, task);
  }

  async function safeTicketSend(channel, payload, label) {
    try {
      return await channel.send(payload);
    } catch (error) {
      console.error(`TICKET SEND ERROR ${channel.id} (${label}):`, error);
      return null;
    }
  }

  async function isBlacklistedTicketUser(interaction, { fresh = false } = {}) {
    if (interaction.member?.roles?.cache?.has(BLACKLIST_ROLE_ID)) return true;
    if (!interaction.guild || !fresh) return false;

    // Sprawdzamy świeży stan roli także po otwarciu modala. Dzięki temu osoba,
    // która dostała Blacklistę między kliknięciem a wysłaniem formularza,
    // nie utworzy ticketa.
    const member = await interaction.guild.members
      .fetch({ user: interaction.user.id, force: true })
      .catch(() => null);

    return Boolean(member?.roles?.cache?.has(BLACKLIST_ROLE_ID));
  }

  async function rejectBlacklistedTicket(interaction, options = {}) {
    if (!(await isBlacklistedTicketUser(interaction, options))) return false;

    const payload = {
      content: `${EMOJI.no} Nie możesz utworzyć ticketa, ponieważ jesteś na Blackliście.`
    };

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(payload).catch(() => {});
    } else {
      await interaction.reply({ ...payload, flags: 64 }).catch(() => {});
    }

    return true;
  }

  function formatMoney(value) {
    return `${Number(value || 0).toFixed(2)} PLN`;
  }

  function formatCurrency(value, currency = "PLN") {
    return `${Number(value || 0).toFixed(2)} ${String(currency || "PLN").toUpperCase()}`;
  }

  function formatCompactCurrency(value, currency = "PLN") {
    const num = Number(value || 0);
    const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2);
    return `${formatted} ${String(currency || "PLN").toUpperCase()}`;
  }

  function cleanTicketName(name) {
    return String(name || "ticket")
      .toLowerCase()
      .replace(/[\s_]+/g, "-")
      .replace(/[^a-z0-9ąćęłńóśźż-]/gi, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 85) || "ticket";
  }

  function unlockTicketName(baseName) {
    const clean = cleanTicketName(baseName).replace(/^lock-/, "").replace(/^unlock-/, "");
    return `unlock-${clean}`;
  }

  function lockTicketName(currentName) {
    const clean = cleanTicketName(currentName).replace(/^unlock-/, "").replace(/^lock-/, "");
    return `lock-${clean}`;
  }

  let legitRenameTimer = null;
  let pendingLegitCount = null;
  let legitRenameRetryTimer = null;
  let lastLegitChannelName = null;

  async function updateLegitCounterChannel(guild, count, attempt = 1) {
    const settings = store.read("settings");
    const prefix = "│✅・legitˑcheck→";
    const channelId = LEGIT_CHECK_CHANNEL_ID;
    const safeCount = Math.max(0, Number(count) || 0);

    settings.legitCounterChannelId = channelId;
    settings.legitCounterChannelPrefix = prefix;
    settings.legitCount = safeCount;
    store.write("settings", settings);

    // Pobieranie globalne działa także wtedy, gdy guild cache nie jest jeszcze gotowy.
    let channel = await client.channels.fetch(channelId, { force: true }).catch(err => {
      console.error(`LEGIT COUNTER FETCH ERROR (${channelId}):`, err?.message || err);
      return null;
    });
    if (!channel && guild) {
      channel = await guild.channels.fetch(channelId, { force: true }).catch(() => null);
    }

    if (!channel || typeof channel.setName !== 'function') {
      console.error(`LEGIT COUNTER: kanał ${channelId} nie istnieje albo nie można zmienić jego nazwy.`);
      return false;
    }

    const newName = `${prefix}${safeCount}`;
    if (channel.name === newName) {
      console.log(`✅ LEGIT COUNTER bez zmian: ${newName}`);
      return true;
    }

    try {
      const previousName = channel.name;
      await channel.setName(newName, `Synchronizacja ${safeCount} wiadomości +rep`);
      lastLegitChannelName = newName;
      console.log(`✅ LEGIT COUNTER: ${previousName} → ${newName}`);
      return true;
    } catch (err) {
      const retryAfterMs = Math.max(
        15_000,
        Number(err?.retry_after || err?.rawError?.retry_after || err?.data?.retry_after || 0) * 1000 || 0
      );
      console.error(`❌ LEGIT COUNTER RENAME ERROR (próba ${attempt}):`, err?.message || err);

      // Discord ogranicza częstotliwość zmian nazwy kanału. Zachowujemy najnowszy
      // wynik i ponawiamy zmianę po czasie wskazanym przez API (lub po 10 minutach).
      pendingLegitCount = safeCount;
      if (legitRenameRetryTimer) clearTimeout(legitRenameRetryTimer);
      const delay = retryAfterMs > 15_000 ? retryAfterMs + 1000 : 10 * 60 * 1000;
      legitRenameRetryTimer = setTimeout(() => {
        legitRenameRetryTimer = null;
        updateLegitCounterChannel(guild, pendingLegitCount, attempt + 1).catch(() => {});
      }, delay);
      console.log(`⏳ LEGIT COUNTER: ponowna próba za ${Math.ceil(delay / 1000)} s.`);
      return false;
    }
  }

  // Łączy wiele szybkich zmian w jedną zmianę nazwy kanału. Discord mocno
  // ogranicza częstotliwość zmiany nazw kanałów.
  function scheduleLegitCounterRename(guild, count) {
    pendingLegitCount = Math.max(0, Number(count) || 0);
    if (legitRenameTimer) clearTimeout(legitRenameTimer);
    legitRenameTimer = setTimeout(async () => {
      const value = pendingLegitCount;
      legitRenameTimer = null;
      await updateLegitCounterChannel(guild, value);
    }, 1500);
  }

  function parseLegitMessage(content) {
    const text = String(content || '').trim();
    if (!text.toLowerCase().startsWith('+rep')) return null;

    const amountMatches = [...text.matchAll(/(\d+(?:[.,]\d{1,2})?)\s*pln\b/gi)];
    const lastAmount = amountMatches.at(-1);
    const amount = lastAmount ? Number(lastAmount[1].replace(',', '.')) : 0;

    let description = text
      .replace(/^\+rep\s*/i, '')
      .replace(/<@!?\d+>/g, '')
      .replace(/\b(?:purchased|exchanged|bought|zakupiono|kupiono)\b/i, '')
      .replace(/(\d+(?:[.,]\d{1,2})?)\s*pln\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!description) description = 'Zakup z legit checka';
    return { amount, description };
  }

  async function resolveLegitCustomerId(message) {
    if (!message.guild) return null;

    // Zwykły +rep przypisujemy autorowi wiadomości.
    if (!message.webhookId && !message.author?.bot) return message.author?.id || null;

    // Automatyczne LC wysyłane webhookiem ma nazwę: "username [ Automatyczne LC ]".
    const rawName = String(message.author?.username || '').replace(/\s*\[.*$/i, '').trim();
    if (!rawName) return null;

    await message.guild.members.fetch().catch(() => null);
    const lowered = rawName.toLowerCase();
    const member = message.guild.members.cache.find(m => {
      const names = [m.user.username, m.user.globalName, m.displayName].filter(Boolean);
      return names.some(name => String(name).toLowerCase() === lowered);
    });
    return member?.id || null;
  }

  async function importLegitMessageToCustomer(message, source = 'legit_history') {
    const parsed = parseLegitMessage(message.content);
    if (!parsed) return { created: false, reason: 'not_rep' };

    const userId = await resolveLegitCustomerId(message);
    if (!userId) {
      console.log(`LEGIT IMPORT: nie udało się przypisać klienta dla wiadomości ${message.id}.`);
      return { created: false, reason: 'customer_not_found' };
    }

    return store.importLegitTransaction({
      messageId: message.id,
      userId,
      amount: parsed.amount,
      description: parsed.description,
      channelId: message.channel.id,
      createdAt: message.createdAt?.toISOString?.() || new Date().toISOString(),
      source
    });
  }

  // Liczy wszystkie istniejące wiadomości +rep z historii kanału LC.
  // Dzięki temu licznik działa również dla wiadomości wysłanych przed aktualizacją bota.
  async function syncLegitCounterFromHistory(guild) {
    if (!guild) return 0;

    const legitChannel = await guild.channels.fetch(LEGIT_CHECK_CHANNEL_ID).catch(() => null);
    if (!legitChannel?.messages?.fetch) {
      console.log("LEGIT HISTORY SYNC: nie znaleziono kanału LC lub brak dostępu do historii.");
      return Number(store.read("settings").legitCount || 0);
    }

    let before;
    let total = 0;

    while (true) {
      const batch = await legitChannel.messages.fetch({
        limit: 100,
        ...(before ? { before } : {})
      }).catch(err => {
        console.log("LEGIT HISTORY FETCH ERROR:", err.message);
        return null;
      });

      if (!batch || batch.size === 0) break;

      for (const msg of batch.values()) {
        // Liczymy także wiadomości botów i webhooków (np. Automatyczne LC),
        // o ile ich treść zaczyna się od +rep.
        if (msg.content?.trim().toLowerCase().startsWith("+rep")) {
          total += 1;
          await importLegitMessageToCustomer(msg, 'legit_history');
        }
      }

      before = batch.last().id;
      if (batch.size < 100) break;
    }

    store.setLegitCount(total);
    await updateLegitCounterChannel(guild, total);
    console.log(`✅ Licznik LC zsynchronizowany z historią: ${total}`);
    return total;
  }

  function componentEmoji(value, fallback) {
    const match = String(value || "").trim().match(/^<(a?):([A-Za-z0-9_]+):(\d+)>$/);
    if (!match) return fallback;
    return { animated: match[1] === "a", name: match[2], id: match[3] };
  }

  function ticketButtons(isClaimed = false) {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("close_ticket")
        .setLabel("Zamknij Ticketa")
        .setEmoji(componentEmoji(EMOJI.trash, { id: "1531782822589628597", name: "kosz" }))
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(isClaimed ? "unclaim_ticket" : "claim_ticket")
        .setLabel(isClaimed ? "Oddaj Ticketa" : "Przejmij Ticketa")
        .setEmoji(componentEmoji(isClaimed ? EMOJI.unlock : EMOJI.ticket, isClaimed ? { id: "1531782511158362174", name: "strzalka" } : { id: "1531782543022489741", name: "staff" }))
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("ticket_settings")
        .setLabel("Ustawienia Ticketa")
        .setEmoji(componentEmoji(EMOJI.setting, { id: "1531782955838734406", name: "ustawienia" }))
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("send_legit_check")
        .setLabel("Wyślij Legit Check")
        .setEmoji(componentEmoji(EMOJI.legit, { id: "1531782808354160861", name: "legit" }))
        .setStyle(ButtonStyle.Success)
    );
  }

  function closeConfirmationButtons() {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("confirm_close_ticket")
        .setLabel("Tak, zamknij")
        .setEmoji(componentEmoji(EMOJI.yes, { id: "1531787118479802539", name: "tak_animowane", animated: true }))
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId("cancel_close_ticket")
        .setLabel("Anuluj")
        .setEmoji(componentEmoji(EMOJI.no, { id: "1531787149177786379", name: "nie_animowane", animated: true }))
        .setStyle(ButtonStyle.Secondary)
    );
  }

  function createPurchaseLegitModal() {
    const itemInput = new TextInputBuilder()
      .setCustomId("purchase_item")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Np. YT Premium FA [LIFETIME]")
      .setRequired(true);

    const amountInput = new TextInputBuilder()
      .setCustomId("purchase_amount")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Np. 24")
      .setRequired(true);

    const methodSelect = new StringSelectMenuBuilder()
      .setCustomId("purchase_method")
      .setPlaceholder("Wybierz metodę płatności")
      .setRequired(true)
      .addOptions(exchangeMethodOptions());

    return new ModalBuilder()
      .setCustomId("purchase_legit_modal")
      .setTitle("Legit check zakupu")
      .addLabelComponents(
        new LabelBuilder()
          .setLabel("CO KUPIŁ KLIENT?")
          .setTextInputComponent(itemInput),
        new LabelBuilder()
          .setLabel("KWOTA")
          .setTextInputComponent(amountInput),
        new LabelBuilder()
          .setLabel("METODA PŁATNOŚCI")
          .setStringSelectMenuComponent(methodSelect)
      );
  }

  function parseUserId(value) {
    const match = String(value || "").trim().match(/\d{17,20}/);
    return match ? match[0] : null;
  }

  function createMiddlemanModal() {
    return new ModalBuilder()
      .setCustomId("middleman_modal")
      .setTitle("Middleman")
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("middleman_user_id")
            .setLabel("ID osoby do dodania")
            .setPlaceholder("Np. 123456789012345678")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );
  }

  function createMiddlemanLegitModal() {
    return new ModalBuilder()
      .setCustomId("middleman_legit_modal")
      .setTitle("Legit check middleman")
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("middleman_legit_amount")
            .setLabel("Kwota")
            .setPlaceholder("Np. 100")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );
  }

  // =========================================
  // EMOJI
  // =========================================
  const EMOJI = {

    // =========================
    // TICKETY / SYSTEM
    // =========================
    ticket: "<:staff:1531782543022489741>",
    pin: "<:PIN:1531782665550958692>",
    zap: "<:PIORUN:1531782649520062515>",
    lock: "<:ZAMKNIETE:1531782808354160861>",
    unlock: "<:strzalka:1531782511158362174>",
    warning: "<:PILNE:1531782439427375156>",
    support: "<:WSPARCIE:1531782938461470880>",
    admin: "<:ADM:1531782709163327600>",
    list: "<:LIST:1531782725114265641>",
    clock: "<:CZAS:1531782924167418096>",
    setting: "<:ustawienia:1531782955838734406>",
    yes: "<a:tak_animowane:1531787118479802539>",
    no: "<a:nie_animowane:1531787149177786379>",
    trash: "<:kosz:1531782822589628597>",
    legit: "<:legit:1531782808354160861>",
    staff: "<:staff:1531782543022489741>",
    star: "<:gwiazdka:1531782993692070010>",
    eth: "<:eth:1531782893867630782>",
    notification: "<:dzwonek:1531782612715045006>",
    paint: "<:pedzel:1531782680478355637>",

    // =========================
    // MONEY / ANIMOWANE
    // =========================
    money: "<a:m_:1531783276513988658>",
    arrow: "<a:Arrow_White:1531783232914325656>",
    nitro: "<:boost:1531783014101684358>",

    // =========================
    // PAYMENT METHODS
    // =========================
    blik: "<:blik:1531787093829877860>",
    kodblik: "<:blik:1531787093829877860>",
    paypal: "<:paypal:1531787060002816170>",
    crypto: "<:crypto:1532135351177711846>",
    ltc: "<:ltc:1531787035701149859>",
    psc: "<:psc:1532134536035434667>",
    skrill: "<:SKRILL:1531787166005465149>",
    vinted: "<:donacja:1531782908774449323>",
    zen: "<:gwiazdka:1531782993692070010>",

    // =========================
    // SHOP / STREAMING
    // =========================
    spotify: "<:Spotify:1531782557308420406>",
    netflix: "<:Netflix:1531782993692070010>",
    ytpremium: "<:ytpremium:1531782411682320417>",
    hbomax: "<:HBOmax:1531782993692070010>",
    crunchyroll: "<:CRUNCHYROLL:1531782741064941588>",
    disney: "<:DISNEY:1531782993692070010>",
    primevideo: "<:primevideo:1531782993692070010>",
    chatgpt: "<:521605chatgpt:1531782976600543232>",
    capcut: "<:Capcut:1531782680478355637>",
    cda: "<:CDA:1531782993692070010>",

    // =========================
    // VPN
    // =========================
    nordvpn: "<:NORDVPN:1531782955838734406>",
    mullvad: "<:mullvad:1531782808354160861>",
    tunnelbear: "<:TUNNELBEARVPN:1531782649520062515>",

    // =========================
    // MIDDLEMAN / SHOP
    // =========================
    middleman: "<:LUDZIE:1531782790209863710>",
    cart: "<:SKLEP:1531782908774449323>",
    box: "<:SKLEP:1531782908774449323>",

    // =========================
    // INNE
    // =========================
    prime: "<:primevideo:1531782993692070010>"
  };

  // =========================================
  // PROWIZJE
  // =========================================
  const rates = {

    "BLIK->PAYPAL": 2,
    "BLIK->CRYPTO": 8,
    "BLIK->LTC": 8,
    "BLIK->SKRILL": 2,

    "KODBLIK->PAYPAL": 6,
    "KODBLIK->CRYPTO": 11,
    "KODBLIK->LTC": 11,
    "KODBLIK->SKRILL": 6,

    "PAYPAL->BLIK": 9,
    "PAYPAL->CRYPTO": 9,
    "PAYPAL->LTC": 9,
    "PAYPAL->SKRILL": 9,

    "CRYPTO->BLIK": 4,
    "CRYPTO->KODBLIK": 4,
    "CRYPTO->PAYPAL": 4,
    "CRYPTO->LTC": 4,
    "CRYPTO->SKRILL": 4,

    "LTC->BLIK": 4,
    "LTC->KODBLIK": 4,
    "LTC->PAYPAL": 4,
    "LTC->CRYPTO": 4,
    "PSC->BLIK": 11,
    "PSC->KODBLIK": 11,
    "PSC->PAYPAL": 11,
    "PSC->CRYPTO": 13,
    "PSC->LTC": 13,
    "PSC->SKRILL": 11,
    "SKRILL->BLIK": 9,
    "SKRILL->KODBLIK": 9,
    "SKRILL->PAYPAL": 9,
    "SKRILL->CRYPTO": 9,
    "SKRILL->LTC": 9,
    "VINTED->BLIK": 9,
    "VINTED->PAYPAL": 9,
    "VINTED->LTC": 9,
    "VINTED->CRYPTO": 9,
    "ZEN->BLIK": 4,
    "ZEN->PAYPAL": 4,
    "ZEN->LTC": 4,
    "ZEN->CRYPTO": 4,
    "BLIK->VINTED": 8,
    "PAYPAL->VINTED": 9,
    "LTC->VINTED": 4,
    "CRYPTO->VINTED": 4,
  };

  // =========================================
  // MENU
  // =========================================
  function createMenu() {
    return new StringSelectMenuBuilder()
      .setCustomId("ticket_select")
      .setPlaceholder("Wybierz interesującą Cię kategorię ticketa.")
      .addOptions(
        {
          label: "Wymiana waluty",
          description: "Wymiana metod płatności",
          value: "exchange",
          emoji: { id: "1532046529349816552", name: "exchange" }
        },
        {
          label: "Zakup",
          description: "Kupno produktu lub usługi",
          value: "buy",
          emoji: { id: "1531783276513988658", name: "pieniadze", animated: true }
        },
        {
          label: "Pomoc",
          description: "Wsparcie administracji",
          value: "help",
          emoji: { id: "1531782938461470880", name: "chat" }
        },
        {
          label: "Middleman",
          description: "Usługa bezpiecznego pośrednika",
          value: "middleman",
          emoji: { id: "1531782790209863710", name: "ludzie" }
        }
      );
  }

  function buildFlashTicketPanel(title, description, options = {}) {
    const {
      banner = true,
      bannerUrl = BANNER_TICKET_URL,
      bannerFile = null,
      rows = [],
      headerEmoji = EMOJI.zap
    } = options;

    const payload = buildV2Panel({
      accentColor: EMBED_COLOR,
      bannerUrl: banner ? bannerUrl : null,
      bannerFirst: false,
      bannerAfterRows: false,
      title: panelTitle(`ғʟᴀѕʜ sʜᴏᴘ × ${String(title)}`, headerEmoji),
      description: String(description || '').trim(),
      rows,
      footer: panelFooter()
    });

    if (banner && bannerFile && fs.existsSync(bannerFile)) {
      payload.files = [{
        attachment: bannerFile,
        name: path.basename(bannerFile)
      }];
    }

    return payload;
  }

  function ticketPanelPayload() {
    const menu = createMenu();

    return {
      ...buildFlashTicketPanel('ᴛɪᴄᴋᴇᴛʏ', [
        `> ${EMOJI.money} **︲ Chcesz wymienić** swoją __kaskę__ lub potrzebujesz **pomocy** od __administracji__? Bądź cokolwiek innego?`,
        '',
        `> ${EMOJI.arrow} **︲ Wybierz kategorię z listy __poniżej__**, a my się tym **zajmiemy!**`
      ].join('\n'), {
        rows: [new ActionRowBuilder().addComponents(menu)],
        headerEmoji: EMOJI.support
      })
    };
  }


  function exchangeMethodOptions(selectedValue = null) {
    const methods = [
      { label: "BLIK", value: "BLIK", emoji: componentEmoji(EMOJI.blik, "BLIK") },
      { label: "KOD BLIK", value: "KODBLIK", emoji: componentEmoji(EMOJI.kodblik, "BLIK") },
      { label: "LTC", value: "LTC", emoji: componentEmoji(EMOJI.ltc, "LTC") },
      { label: "PAYPAL", value: "PAYPAL", emoji: componentEmoji(EMOJI.paypal, "PAYPAL") },
      { label: "CRYPTO", value: "CRYPTO", emoji: componentEmoji(EMOJI.crypto, "CRYPTO") },
      { label: "PSC", value: "PSC", emoji: componentEmoji(EMOJI.psc, "PSC") },
      { label: "SKRILL", value: "SKRILL", emoji: componentEmoji(EMOJI.skrill, "SKRILL") },
      { label: "VINTED", value: "VINTED", emoji: EMOJI.vinted },
      { label: "ZEN", value: "ZEN", emoji: EMOJI.zen }
    ];

    return methods.map(method => {
      const option = new StringSelectMenuOptionBuilder()
        .setLabel(method.label)
        .setValue(method.value)
        .setEmoji(method.emoji);

      if (method.value === selectedValue) option.setDefault(true);
      return option;
    });
  }

  function currencyOptions(selectedValue = null) {
    const currencies = [
      { label: "PLN", value: "PLN", emoji: "🇵🇱" },
      { label: "EUR", value: "EUR", emoji: "🇪🇺" },
      { label: "USD", value: "USD", emoji: "🇺🇸" }
    ];

    return currencies.map(currency => {
      const option = new StringSelectMenuOptionBuilder()
        .setLabel(currency.label)
        .setValue(currency.value)
        .setEmoji(currency.emoji);

      if (currency.value === selectedValue) option.setDefault(true);
      return option;
    });
  }

  function normalizeExchangeMethod(value) {
    const v = String(value || "").trim().toUpperCase().replace(/\s+/g, "");
    if (["BLIK", "KODBLIK", "PAYPAL", "LTC", "CRYPTO", "PSC", "SKRILL", "VINTED", "ZEN"].includes(v)) return v;
    if (v === "KOD-BLIK" || v === "KOD_BLIK") return "KODBLIK";
    return null;
  }

  function normalizeCurrency(value) {
    const v = String(value || "PLN").trim().toUpperCase();
    return ["PLN", "EUR", "USD"].includes(v) ? v : "PLN";
  }

  function displayExchangeMethod(value) {
    const v = normalizeExchangeMethod(value) || String(value || "").toUpperCase();
    if (v === "KODBLIK") return "KOD BLIK";
    return v;
  }

  function methodEmoji(value) {
    const v = normalizeExchangeMethod(value);
    if (v === "BLIK") return EMOJI.blik;
    if (v === "KODBLIK") return EMOJI.kodblik;
    if (v === "PAYPAL") return EMOJI.paypal;
    if (v === "LTC") return EMOJI.ltc;
    if (v === "CRYPTO") return EMOJI.crypto;
    if (v === "PSC") return EMOJI.psc;
    if (v === "SKRILL") return EMOJI.skrill;
    if (v === "VINTED") return EMOJI.vinted;
    if (v === "ZEN") return EMOJI.zen;
    return EMOJI.money;
  }

  function currencyEmoji(value) {
    const v = normalizeCurrency(value);
    if (v === "PLN") return "🇵🇱";
    if (v === "EUR") return "🇪🇺";
    if (v === "USD") return "🇺🇸";
    return "💱";
  }

  function getExchangeInfoFromTicket(channel) {
    const topicParts = String(channel?.topic || "").split(":");
    const topicFrom = normalizeExchangeMethod(topicParts[3]);
    const topicTo = normalizeExchangeMethod(topicParts[4]);
    const topicCurrency = normalizeCurrency(topicParts[5]);

    if (topicFrom && topicTo) {
      return { from: topicFrom, to: topicTo, currency: topicCurrency };
    }

    const parts = cleanTicketName(channel?.name || "")
      .replace(/^lock-/, "")
      .replace(/^unlock-/, "")
      .split("-");

    const from = normalizeExchangeMethod(parts[0]);
    const to = normalizeExchangeMethod(parts[1]);

    return {
      from: from || "BLIK",
      to: to || "LTC",
      currency: "PLN"
    };
  }

  function getModalSelectValue(fields, customId) {
    if (typeof fields?.getStringSelectValues === "function") {
      const values = fields.getStringSelectValues(customId);
      if (Array.isArray(values) && values.length) return values[0];
    }

    const field = fields?.fields?.get(customId) || fields?.getField?.(customId);
    if (Array.isArray(field?.values) && field.values.length) return field.values[0];
    if (typeof field?.value === "string") return field.value;
    return "";
  }

  function createExchangeModal() {
    const modal = new ModalBuilder()
      .setCustomId("exchange_full_modal")
      .setTitle("Potrzebne informacje.");

    const amountInput = new TextInputBuilder()
      .setCustomId("exchange_amount")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Np. 100")
      .setRequired(true);

    const amountLabel = new LabelBuilder()
      .setLabel("JAKA KWOTA.")
      .setTextInputComponent(amountInput);

    const fromSelect = new StringSelectMenuBuilder()
      .setCustomId("exchange_from")
      .setPlaceholder("× Nie wybrałeś/aś żadnej opcji.")
      .setRequired(true)
      .addOptions(exchangeMethodOptions());

    const fromLabel = new LabelBuilder()
      .setLabel("Z CZEGO:")
      .setStringSelectMenuComponent(fromSelect);

    const toSelect = new StringSelectMenuBuilder()
      .setCustomId("exchange_to")
      .setPlaceholder("× Nie wybrałeś/aś żadnej opcji.")
      .setRequired(true)
      .addOptions(exchangeMethodOptions());

    const toLabel = new LabelBuilder()
      .setLabel("NA CO:")
      .setStringSelectMenuComponent(toSelect);

    const currencySelect = new StringSelectMenuBuilder()
      .setCustomId("exchange_currency")
      .setPlaceholder("PLN")
      .setRequired(true)
      .addOptions(currencyOptions("PLN"));

    const currencyLabel = new LabelBuilder()
      .setLabel("JAKĄ WALUTĘ POSIADASZ:")
      .setStringSelectMenuComponent(currencySelect);

    return modal.addLabelComponents(
      amountLabel,
      fromLabel,
      toLabel,
      currencyLabel
    );
  }


  function rateMethod(value) {
    return normalizeExchangeMethod(value);
  }

  function calculateExchange(amount, from, to, currency = "PLN") {
    const numericAmount = Number(String(amount).trim().replace(",", "."));
    const normalizedFrom = normalizeExchangeMethod(from);
    const normalizedTo = normalizeExchangeMethod(to);
    const normalizedCurrency = normalizeCurrency(currency);
    const percent = rates[`${rateMethod(normalizedFrom)}->${rateMethod(normalizedTo)}`];

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return null;
    if (!normalizedFrom || !normalizedTo || normalizedFrom === normalizedTo) return null;
    if (!Number.isFinite(percent)) return null;

    const percentageFee = (numericAmount * percent) / 100;
    const fee = Math.max(percentageFee, 3);
    const afterFee = Math.floor((numericAmount - fee) * 10) / 10;
    if (afterFee < 0) return null;

    return {
      amount: numericAmount,
      from: normalizedFrom,
      to: normalizedTo,
      currency: normalizedCurrency,
      percent,
      fee: Number(fee.toFixed(2)),
      afterFee: Number(afterFee.toFixed(2))
    };
  }

  function buildExchangePanel(data, userMention, rows = []) {
    const userId = data?.userId || parseUserId(userMention);
    const tagText = userId ? `<@${userId}>` : String(userMention || "użytkownik");
    const usernameText = data?.userTag || (tagText.startsWith('<@') ? 'nieznany' : tagText);

    return buildFlashTicketPanel('ᴘᴏᴅꜱᴜᴍᴏᴡᴀɴɪᴇ ᴡʏᴍɪᴀɴʏ', [
      `### ${EMOJI.staff} ︲ Informacje O Użytkowniku:`,
      `> ・ ${EMOJI.arrow} **︲ Ping:** ${tagText}`,
      `> ・ ${EMOJI.arrow} **︲ TAG:** \`${usernameText}\``,
      `> ・ ${EMOJI.arrow} **︲ ID Użytkownika:** \`${userId || "brak"}\``,
      `### ${EMOJI.notification} ︲ Informacje O Transakcji:`,
      `> ・ ${EMOJI.arrow} **︲ Kategoria Ticketa:** \`Wymiana\``,
      `> ・ ${EMOJI.arrow} **︲ Wymieniasz:** \`${displayExchangeMethod(data.from)}\``,
      `> ・ ${EMOJI.arrow} **︲ Na:** \`${displayExchangeMethod(data.to)}\``,
      `> ・ ${EMOJI.arrow} **︲ Kwota:** \`${formatCompactCurrency(data.amount, data.currency)}\``,
      `> ・ ${EMOJI.arrow} **︲ Otrzymasz:** \`${formatCurrency(data.afterFee, data.currency)}\``
    ].join("\n"), { rows, headerEmoji: EMOJI.money });
  }

  function buildTicketInfoEmbed() {
    return buildFlashTicketPanel('ɪɴꜰᴏʀᴍᴀᴄᴊᴀ', [
        `> ${EMOJI.arrow} ︲ **__NIE__ ODPOWIADAMY** za __wysłane__ kody \`PSC\`/\`BLIK\` *(lub przelewanie środków)* na __nie przejętym__ tickecie!`,
        `> ${EMOJI.arrow} ︲ **Nie __wykonujemy__** wymian \`1:1\` *(czyli, że **dostajesz** tyle ile **dałeś**)* - takie tickety __**będą**__ odrazu **zamykane**.`,
        `> ${EMOJI.arrow} ︲ Prowizje **\`PSC\`** bez paragonu **__znacząco__** się różnią od **prowizji** **\`PSC\`** z paragonem.`
      ].join("\n"), { banner: false, headerEmoji: EMOJI.notification });
  }

  function buildLegitRequestPanel(clientId, legitText) {
    return buildFlashTicketPanel('ʟᴇɢɪᴛ ᴄʜᴇᴄᴋ', [
        `### ${EMOJI.legit} ︲ Prośba o Legit Checka`,
        `> -# ${EMOJI.arrow} ︲ Prosimy o wystawienie Legit Checka ${clientId ? `<@${clientId}>` : 'klientowi'}.`,
        `### ${EMOJI.paint} ︲ Wzór:`,
        `\`\`\`${legitText}\`\`\``,
        `> -# ${EMOJI.arrow} ︲ Ticket zostanie **automatycznie zamknięty** po wystawieniu **voucha** na <#${LEGIT_CHECK_CHANNEL_ID}>.`
      ].join('\n'), {
        bannerUrl: BANNER_LEGIT.url,
        bannerFile: BANNER_LEGIT.file,
        headerEmoji: EMOJI.zap
      });
  }

  async function sendLegitRequest(interaction, clientId, legitText) {
    // Potwierdzamy interakcję od razu, a sam panel wysyłamy jako zwykłą
    // wiadomość kanału. Upload grafiki nie blokuje wtedy odpowiedzi przycisku.
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ flags: 64 });
    }

    const panel = buildLegitRequestPanel(clientId, legitText);
    if (clientId) {
      panel.allowedMentions = { users: [clientId] };
    }

    await interaction.channel.send(panel);

    if (interaction.deferred && !interaction.replied) {
      await interaction.editReply({
        content: `${EMOJI.yes} Legit Check został wysłany do ticketa.`
      });
    }
  }

  function buildExchangeDataFromChannel(channel) {
    const topicParts = String(channel?.topic || "").split(":");
    if (topicParts?.[1] !== "exchange") return null;

    const amount = topicParts?.[2] || "0";
    const info = getExchangeInfoFromTicket(channel);
    const calculated = calculateExchange(amount, info.from, info.to, info.currency);
    if (!calculated) return null;

    const clientId = topicParts?.[0] || null;
    return { ...calculated, userId: clientId };
  }

  function createTicketSettingsModal(channel) {
    const topicParts = String(channel?.topic || "").split(":");
    const current = exchangeData.get(channel.id) || calculateExchange(
      topicParts[2],
      topicParts[3],
      topicParts[4],
      topicParts[5]
    );

    const amountInput = new TextInputBuilder()
      .setCustomId("settings_amount")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Np. 50")
      .setValue(current ? String(current.amount) : "")
      .setRequired(true);

    const fromSelect = new StringSelectMenuBuilder()
      .setCustomId("settings_from")
      .setPlaceholder("Wybierz metodę źródłową")
      .setRequired(true)
      .addOptions(exchangeMethodOptions(current?.from));

    const toSelect = new StringSelectMenuBuilder()
      .setCustomId("settings_to")
      .setPlaceholder("Wybierz metodę docelową")
      .setRequired(true)
      .addOptions(exchangeMethodOptions(current?.to));

    const currencySelect = new StringSelectMenuBuilder()
      .setCustomId("settings_currency")
      .setPlaceholder("Wybierz walutę")
      .setRequired(true)
      .addOptions(currencyOptions(current?.currency || "PLN"));

    return new ModalBuilder()
      .setCustomId("ticket_settings_modal")
      .setTitle("Ustawienia ticketa")
      .addLabelComponents(
        new LabelBuilder()
          .setLabel("KWOTA WYMIANY")
          .setTextInputComponent(amountInput),
        new LabelBuilder()
          .setLabel("Z CZEGO")
          .setDescription("Wybierz metodę, którą klient posiada")
          .setStringSelectMenuComponent(fromSelect),
        new LabelBuilder()
          .setLabel("NA CO")
          .setDescription("Wybierz metodę, którą klient chce otrzymać")
          .setStringSelectMenuComponent(toSelect),
        new LabelBuilder()
          .setLabel("WALUTA")
          .setStringSelectMenuComponent(currencySelect)
      );
  }

  async function syncTicketEmbeds(channel, data) {
    const clientId = String(channel.topic || "").split(":")[0];
    const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    if (!messages) return 0;

    let edited = 0;
    for (const message of messages.values()) {
      if (message.author.id !== client.user.id) continue;

      const firstEmbed = message.embeds[0];
      const text = [
        firstEmbed?.title || "",
        firstEmbed?.description || "",
        messageComponentText(message)
      ].join("\n");
      if (!/WYMIANA WALUTY|PODSUMOWANIE WYMIANY|Informacje O Transakcji/i.test(text)) continue;

      await message.edit({
        ...buildExchangePanel(
          { ...data, userId: clientId || data?.userId },
          clientId ? `<@${clientId}>` : "użytkownik",
          [ticketButtons(Boolean(getClaimedUserId(channel)))]
        ),
        content: null,
        embeds: []
      }).catch(err => console.error("TICKET PANEL EDIT ERROR:", err?.message || err));
      edited += 1;
    }

    return edited;
  }

  function getClaimedUserId(channel) {
    const saved = claimedTickets.get(channel.id);
    if (saved) return saved;

    const overwrites = channel.permissionOverwrites?.cache;
    if (!overwrites) return null;

    const clientId = String(channel.topic || "").split(":")[0];
    const overwrite = overwrites.find(item =>
      item.type === 1 &&
      item.id !== clientId &&
      item.id !== client.user.id &&
      item.allow?.has?.(PermissionsBitField.Flags.ManageMessages)
    );

    return overwrite?.id || null;
  }

  // =========================================
  // READY
  // =========================================
  client.once(Events.ClientReady, async () => {
    try {
      const channel = await client.channels.fetch(PANEL_CHANNEL_ID, { force: true });

      if (!channel?.isTextBased?.() || typeof channel.send !== 'function') {
        throw new Error(`Kanał ticketów ${PANEL_CHANNEL_ID} nie jest dostępny.`);
      }

      // Wymuszamy świeży panel Components V2. Dzięki temu stary, mały embed
      // nie zostanie ponownie wykorzystany przez zapisane ID wiadomości.
      const oldPanels = await findPanelMessages(channel, {
        customId: 'ticket_select',
        componentTextIncludesAny: [
          'ғʟᴀѕʜ sʜᴏᴘ × ᴛɪᴄᴋᴇᴛʏ',
          'ғʟᴀѕʜ sʜᴏᴘ × ѕᴛᴡᴏ́ʀᴢ ᴛɪᴄᴋᴇᴛ',
          'FLASH SHOP × TICKETY'
        ],
        embedTitleIncludesAny: ['TICKETY', 'WYMIANA'],
        maxScan: 1500
      });

      for (const oldPanel of oldPanels) {
        await oldPanel.delete().catch(() => {});
      }

      const oldInfoMessages = await findPanelMessages(channel, {
        embedTitleIncludesAny: ['INFORMACJA'],
        componentTextIncludesAny: ['NIE ODPOWIADAMY', 'ɪɴꜰᴏʀᴍᴀᴄᴊᴀ'],
        maxScan: 1500
      });

      for (const oldInfo of oldInfoMessages) {
        await oldInfo.delete().catch(() => {});
      }

      await channel.send(ticketPanelPayload());
      await channel.send(buildTicketInfoEmbed());
      console.log('✅ Jednolity panel ticketów został wysłany.');
    } catch (error) {
      console.error('❌ Panel ticketów:', error?.stack || error);
    }
  });

  // =========================================
  // INTERACTIONS
  // =========================================
  // Obsługa licznika LC i Panelu Klienta znajduje się w customerLegitSystem.js.

  client.on(Events.InteractionCreate, async (interaction) => {
    try {

    // =========================
    // MENU
    // =========================
    if (
      interaction.isStringSelectMenu() &&
      interaction.customId === "ticket_select"
    ) {

      if (await rejectBlacklistedTicket(interaction)) return;

      const type = interaction.values[0];

      // =====================================
      // CHECK EXISTING TICKET
      // =====================================
      const existing =
        interaction.guild.channels.cache.find(c =>
          c.topic?.startsWith(interaction.user.id)
        );

      if (existing)
        return interaction.reply({
          content: `${EMOJI.warning} Masz już ticket: ${existing}`,
          flags: 64
        });

      // =====================================
      // EXCHANGE
      // =====================================
      if (type === "exchange") {
        return interaction.showModal(createExchangeModal());
      }

      if (type === "middleman") {
        return interaction.showModal(createMiddlemanModal());
      }

      // =====================================
      // CATEGORY NAME
      // =====================================
      let categoryName = "Pomoc";

      if (type === "buy")
        categoryName = "Zakup";

      if (type === "middleman")
        categoryName = "Middleman";

      // =====================================
      // CREATE CHANNEL
      // =====================================
      await interaction.deferReply({ flags: 64 });

      const channel =
        await interaction.guild.channels.create({

          name:
            unlockTicketName(`${type}-${interaction.user.username}`),

          parent: CATEGORY_UNCLAIMED_ID,

          topic:
            `${interaction.user.id}:${type}`,

          type:
            ChannelType.GuildText,

          permissionOverwrites: [

            {
              id: interaction.guild.id,
              deny: [PermissionsBitField.Flags.ViewChannel]
            },

            {
              id: interaction.user.id,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ReadMessageHistory,
                PermissionsBitField.Flags.AttachFiles
              ]
            },

            {
              id: REALIZATOR_ROLE_ID,
              allow: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.ReadMessageHistory,
                PermissionsBitField.Flags.ManageMessages
              ]
            }
          ]
        });

      // Rola Klient NIE jest nadawana przy utworzeniu ticketa.
      // Dostanie ją dopiero kupujący po wysłaniu wiadomości LC.

      // =====================================
      // BUTTON
      // =====================================
      try {
        await interaction.editReply({
          content: `${EMOJI.ticket} Ticket został utworzony: ${channel}`
        });
      } finally {
        initializeTicketChannelInBackground(channel, async () => {
      const row = ticketButtons();

      // =====================================
      // EMBED
      // =====================================
      const panel = buildFlashTicketPanel(categoryName.toUpperCase(), [
        `> ${EMOJI.staff} **︲ Użytkownik:** ${interaction.user}`,
        `> ${EMOJI.arrow} **︲ Kategoria:** \`${categoryName}\``,
        '',
        `> -# ${EMOJI.arrow} ︲ Realizator odpowie najszybciej jak to możliwe.`
      ].join("\n"), {
        rows: [row],
        headerEmoji: type === 'buy' ? EMOJI.money : EMOJI.support,
        bannerUrl: type === 'buy' ? BANNER_BUY.url : BANNER_HELP.url,
        bannerFile: type === 'buy' ? BANNER_BUY.file : BANNER_HELP.file
      });

      // =====================================
      // SEND
      // =====================================
      await safeTicketSend(channel, {
        content: `${interaction.user} <@&${REALIZATOR_ROLE_ID}>`,
        allowedMentions: { users: [interaction.user.id], roles: [REALIZATOR_ROLE_ID] }
      }, "ping");
      await safeTicketSend(channel, panel, "panel");
        });
      }

      return;
    }

    // =========================
    // MIDDLEMAN MODAL SUBMIT
    // =========================
    if (interaction.isModalSubmit() && interaction.customId === "middleman_modal") {
      await interaction.deferReply({ flags: 64 });
      if (await rejectBlacklistedTicket(interaction, { fresh: true })) return;

      const otherUserId = parseUserId(interaction.fields.getTextInputValue("middleman_user_id"));

      if (!otherUserId) {
        return interaction.editReply({
          content: `${EMOJI.warning} Podaj poprawne ID uzytkownika.`
        });
      }

      if (otherUserId === interaction.user.id) {
        return interaction.editReply({
          content: `${EMOJI.warning} Nie mozesz dodac samego siebie.`
        });
      }

      const otherMember = await interaction.guild.members.fetch(otherUserId).catch(() => null);

      if (!otherMember) {
        return interaction.editReply({
          content: `${EMOJI.warning} Nie znaleziono takiego uzytkownika na serwerze.`
        });
      }

      const existing = interaction.guild.channels.cache.find(c => c.topic?.startsWith(interaction.user.id));
      if (existing) {
        return interaction.editReply({
          content: `${EMOJI.warning} Masz juz ticket: ${existing}`
        });
      }

      const channel = await interaction.guild.channels.create({
        name: unlockTicketName(`middleman-${interaction.user.username}`),
        parent: CATEGORY_UNCLAIMED_ID,
        topic: `${interaction.user.id}:middleman:${otherUserId}`,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          {
            id: interaction.guild.id,
            deny: [PermissionsBitField.Flags.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.AttachFiles
            ]
          },
          {
            id: otherUserId,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.AttachFiles
            ]
          },
          {
            id: REALIZATOR_ROLE_ID,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.ManageMessages
            ]
          }
        ]
      });

      try {
        await interaction.editReply({
          content: `${EMOJI.ticket} Ticket został utworzony: ${channel}`
        });
      } finally {
        initializeTicketChannelInBackground(channel, async () => {
      const panel = buildFlashTicketPanel('ᴍɪᴅᴅʟᴇᴍᴀɴ', [
        `> ${EMOJI.staff} **︲ Użytkownik:** ${interaction.user}`,
        `> ${EMOJI.middleman} **︲ Dodana osoba:** <@${otherUserId}>`,
        '',
        `> -# ${EMOJI.arrow} ︲ Realizator odpowie najszybciej jak to możliwe.`
      ].join("\n"), { rows: [ticketButtons()], headerEmoji: EMOJI.middleman });

      await safeTicketSend(channel, {
        content: `${interaction.user} <@${otherUserId}> <@&${REALIZATOR_ROLE_ID}>`,
        allowedMentions: { users: [interaction.user.id, otherUserId], roles: [REALIZATOR_ROLE_ID] }
      }, "ping");
      await safeTicketSend(channel, panel, "panel");
        });
      }

      return;
    }

    // =========================
    // EXCHANGE MODAL SUBMIT
    // =========================
    if (interaction.isModalSubmit() && interaction.customId === "exchange_full_modal") {
      await interaction.deferReply({ flags: 64 });
      if (await rejectBlacklistedTicket(interaction, { fresh: true })) return;

      const amount = interaction.fields.getTextInputValue("exchange_amount");
      const from = normalizeExchangeMethod(getModalSelectValue(interaction.fields, "exchange_from"));
      const to = normalizeExchangeMethod(getModalSelectValue(interaction.fields, "exchange_to"));
      const currency = normalizeCurrency(getModalSelectValue(interaction.fields, "exchange_currency"));

      const parsedAmount = Number(String(amount).trim().replace(",", "."));
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return interaction.editReply({
          content: `${EMOJI.warning} Kwota musi być liczbą większą od zera.`
        });
      }

      if (!from || !to) {
        return interaction.editReply({
          content: `${EMOJI.warning} Wybierz poprawne metody płatności.`
        });
      }

      const existing = interaction.guild.channels.cache.find(c => c.topic?.startsWith(interaction.user.id));
      if (existing) {
        return interaction.editReply({
          content: `${EMOJI.warning} Masz już ticket: ${existing}`
        });
      }

      const calculated = calculateExchange(amount, from, to, currency);
      if (!calculated) {
        return interaction.editReply({
          content: `${EMOJI.warning} Ta para wymiany jest niedostępna albo kwota jest zbyt mała.`
        });
      }

      const exchangePayload = {
        ...calculated,
        userId: interaction.user.id,
        userTag: interaction.user.username,
        createdAt: Date.now()
      };

      const channel = await interaction.guild.channels.create({
        name: unlockTicketName(`${from.toLowerCase()}-${to.toLowerCase()}-${interaction.user.username}`),
        parent: CATEGORY_UNCLAIMED_ID,
        topic: `${interaction.user.id}:exchange:${calculated.amount}:${from}:${to}:${currency}`,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
          {
            id: interaction.user.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.AttachFiles
            ]
          },
          {
            id: REALIZATOR_ROLE_ID,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.ManageMessages
            ]
          }
        ]
      });

      exchangeData.set(channel.id, exchangePayload);

      try {
        await interaction.editReply({
          content: `${EMOJI.ticket} Ticket został utworzony: ${channel}`
        });
      } finally {
        initializeTicketChannelInBackground(channel, async () => {
      const panel = buildExchangePanel(exchangePayload, interaction.user, [ticketButtons()]);

      await safeTicketSend(channel, {
        content: `<@&${REALIZATOR_ROLE_ID}>`,
        allowedMentions: { roles: [REALIZATOR_ROLE_ID] }
      }, "ping");
      await safeTicketSend(channel, panel, "panel");
        });
      }

      return;
    }


    // =========================
    // TICKET SETTINGS
    // =========================
    if (interaction.isButton() && interaction.customId === "ticket_settings") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator może zmieniać ustawienia ticketa.`,
          flags: 64
        });
      }

      if (String(interaction.channel.topic || "").split(":")[1] !== "exchange") {
        return interaction.reply({
          content: `${EMOJI.warning} Ustawienia są dostępne tylko na ticketach wymiany.`,
          flags: 64
        });
      }

      return interaction.showModal(createTicketSettingsModal(interaction.channel));
    }

    if (interaction.isModalSubmit() && interaction.customId === "ticket_settings_modal") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({ content: `${EMOJI.warning} Brak uprawnień.`, flags: 64 });
      }

      const amount = interaction.fields.getTextInputValue("settings_amount");
      const from = getModalSelectValue(interaction.fields, "settings_from");
      const to = getModalSelectValue(interaction.fields, "settings_to");
      const currency = getModalSelectValue(interaction.fields, "settings_currency");
      const calculated = calculateExchange(amount, from, to, currency);

      if (!calculated) {
        return interaction.reply({
          content: `${EMOJI.warning} Niepoprawna kwota lub niedostępna para wymiany.`,
          flags: 64
        });
      }

      await interaction.deferReply({ flags: 64 });

      const clientId = String(interaction.channel.topic || "").split(":")[0];
      await interaction.channel.setTopic(
        `${clientId}:exchange:${calculated.amount}:${calculated.from}:${calculated.to}:${calculated.currency}`
      );

      const usernamePart = interaction.channel.name
        .replace(/^lock-/, "")
        .replace(/^unlock-/, "")
        .split("-")
        .slice(2)
        .join("-") || "klient";

      const baseName = `${calculated.from.toLowerCase()}-${calculated.to.toLowerCase()}-${usernamePart}`;
      const nextName = interaction.channel.name.startsWith("lock-")
        ? lockTicketName(baseName)
        : unlockTicketName(baseName);

      await interaction.channel.setName(nextName).catch(() => {});
      exchangeData.set(interaction.channel.id, {
        ...calculated,
        userId: clientId,
        updatedAt: Date.now()
      });

      const edited = await syncTicketEmbeds(interaction.channel, calculated);
      return interaction.editReply({
        content: `${EMOJI.setting} Zapisano ustawienia ticketa. Zaktualizowano wiadomości: ${edited}.`
      });
    }


    // =========================
    // CLAIM BUTTON
    // =========================
    if (interaction.isButton() && interaction.customId === "claim_ticket") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({ content: `${EMOJI.warning} Nie jesteś realizatorem.`, flags: 64 });
      }

      const existingClaim = getClaimedUserId(interaction.channel);
      if (existingClaim) {
        return interaction.reply({
          content: `${EMOJI.warning} Ticket jest już przejęty przez <@${existingClaim}>.`,
          flags: 64
        });
      }

      await interaction.deferReply();

      claimedTickets.set(interaction.channel.id, interaction.user.id);

      await interaction.channel.permissionOverwrites.edit(REALIZATOR_ROLE_ID, { ViewChannel: false }).catch(() => {});
      await interaction.channel.permissionOverwrites.edit(interaction.user.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        ManageMessages: true
      }).catch(() => {});

      await interaction.channel.setParent(CATEGORY_CLAIMED_ID, { lockPermissions: false }).catch(() => {});
      await interaction.channel.setName(lockTicketName(interaction.channel.name)).catch(() => {});

      const panel = buildFlashTicketPanel('ᴛɪᴄᴋᴇᴛ ᴘʀᴢᴇᴊᴇ̨ᴛʏ',
        `> ${EMOJI.arrow} ︲ Twój ticket został przejęty **przez:** ${interaction.user}`,
        {
          bannerUrl: BANNER_CLAIM.url,
          bannerFile: BANNER_CLAIM.file,
          headerEmoji: EMOJI.staff
        }
      );

      const clientId = interaction.channel.topic?.split(":")?.[0];
      await interaction.editReply(panel);

      // Nie blokujemy odpowiedzi przycisku dodatkowym skanowaniem historii
      // ani tymczasowym pingiem klienta.
      const syncedExchangeData = buildExchangeDataFromChannel(interaction.channel);
      void (async () => {
        if (syncedExchangeData) {
          await syncTicketEmbeds(interaction.channel, syncedExchangeData).catch(() => {});
        }
        if (clientId) {
          await interaction.channel.send({
            content: `<@${clientId}>`,
            allowedMentions: { users: [clientId] }
          }).catch(() => {});
        }
      })();
      return;
    }

    // =========================
    // UNCLAIM BUTTON
    // =========================
    if (interaction.isButton() && interaction.customId === "unclaim_ticket") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({ content: `${EMOJI.warning} Nie jesteś realizatorem.`, flags: 64 });
      }

      const claimedUserId = getClaimedUserId(interaction.channel);
      if (!claimedUserId) {
        return interaction.reply({ content: `${EMOJI.warning} Ticket nie jest przejęty.`, flags: 64 });
      }

      await interaction.deferReply();

      await interaction.channel.permissionOverwrites.edit(REALIZATOR_ROLE_ID, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        ManageMessages: true
      }).catch(() => {});

      await interaction.channel.permissionOverwrites.delete(claimedUserId).catch(() => {});
      await interaction.channel.setParent(CATEGORY_UNCLAIMED_ID, { lockPermissions: false }).catch(() => {});
      await interaction.channel.setName(unlockTicketName(interaction.channel.name)).catch(() => {});
      claimedTickets.delete(interaction.channel.id);
      const panel = buildFlashTicketPanel('ᴛɪᴄᴋᴇᴛ ᴏᴅᴘʀᴢᴇ̨ᴛʏ',
        `> ${EMOJI.arrow} ︲ Ticket został odprzyjęty przez: ${interaction.user}`,
        { headerEmoji: EMOJI.staff }
      );

      await interaction.editReply(panel);

      // Odświeżenie podsumowania nie powinno opóźniać odpowiedzi przycisku.
      const syncedExchangeData = buildExchangeDataFromChannel(interaction.channel);
      if (syncedExchangeData) {
        void syncTicketEmbeds(interaction.channel, syncedExchangeData).catch(() => {});
      }

      return;
    }


    // =========================
    // PURCHASE LEGIT MODAL
    // =========================
    if (interaction.isModalSubmit() && interaction.customId === "purchase_legit_modal") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator może wysłać legit check.`,
          flags: 64
        });
      }

      const topicParts = String(interaction.channel.topic || "").split(":");
      const clientId = topicParts?.[0];

      const item = interaction.fields.getTextInputValue("purchase_item").trim();
      const amountRaw = interaction.fields.getTextInputValue("purchase_amount").trim().replace(",", ".");
      const method = displayExchangeMethod(
        getModalSelectValue(interaction.fields, "purchase_method")
      );

      const amountNumber = Number(amountRaw);
      const amountText = Number.isFinite(amountNumber) ? `${amountNumber.toFixed(0)}PLN` : `${amountRaw}PLN`;
      const legitText = `+rep ${interaction.user} Purchased ${item} ${amountText} [${method}]`;

      // Statystyki, historia i rola Klient są aktualizowane dopiero po
      // faktycznym wysłaniu przez klienta wiadomości +rep na kanale LC.

      await sendLegitRequest(interaction, clientId, legitText);

      try {
        const sendTempPing = async (channelId) => {
          if (!clientId || !channelId) return;
          const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
          if (!channel?.isTextBased()) return;
          const msg = await channel.send({ content: `<@${clientId}>` }).catch(() => null);
          if (msg) setTimeout(() => msg.delete().catch(() => {}), 1000);
        };

        await sendTempPing(LEGIT_CHECK_CHANNEL_ID);
        await sendTempPing(REACTION_LEGIT_CHANNEL_ID);
      } catch (err) {
        console.log("PURCHASE LEGIT PING ERROR:", err);
      }

      return;
    }

    // =========================
    // MIDDLEMAN LEGIT MODAL
    // =========================
    if (interaction.isModalSubmit() && interaction.customId === "middleman_legit_modal") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator moze wyslac legit check.`,
          flags: 64
        });
      }

      const topicParts = String(interaction.channel.topic || "").split(":");
      const clientId = topicParts?.[0];
      const claimedUserId = getClaimedUserId(interaction.channel) || interaction.user.id;
      const amountRaw = interaction.fields.getTextInputValue("middleman_legit_amount").trim().replace(",", ".");
      const amountNumber = Number(amountRaw);
      const amountText = Number.isFinite(amountNumber) ? `${amountNumber.toFixed(0)}PLN` : `${amountRaw}PLN`;
      const legitText = `+rep <@${claimedUserId}> Middleman ${amountText}`;

      // Statystyki, historia i rola Klient są aktualizowane dopiero po
      // faktycznym wysłaniu przez klienta wiadomości +rep na kanale LC.

      await sendLegitRequest(interaction, clientId, legitText);

      try {
        const sendTempPing = async (channelId) => {
          if (!clientId || !channelId) return;
          const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
          if (!channel?.isTextBased()) return;
          const msg = await channel.send({ content: `<@${clientId}>` }).catch(() => null);
          if (msg) setTimeout(() => msg.delete().catch(() => {}), 1000);
        };

        await sendTempPing(LEGIT_CHECK_CHANNEL_ID);
        await sendTempPing(REACTION_LEGIT_CHANNEL_ID);
      } catch (err) {
        console.log("MIDDLEMAN LEGIT PING ERROR:", err);
      }

      return;
    }

    // =========================
    // SEND LEGIT CHECK BUTTON
    // =========================
    if (interaction.isButton() && interaction.customId === "send_legit_check") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator może wysłać legit check.`,
          flags: 64
        });
      }

      const topicParts = String(interaction.channel.topic || "").split(":");
      const ticketType = topicParts?.[1];

      if (ticketType === "buy") {
        return interaction.showModal(createPurchaseLegitModal());
      }

      if (ticketType === "middleman") {
        return interaction.showModal(createMiddlemanLegitModal());
      }

      if (ticketType !== "exchange") {
        return interaction.reply({
          content: `${EMOJI.warning} Legit check nie jest dostępny dla tego typu ticketa.`,
          flags: 64
        });
      }

      // Najpierw potwierdzamy kliknięcie. Wysłanie panelu z załącznikiem
      // odbywa się dopiero potem jako zwykła wiadomość kanału.
      await interaction.deferReply({ flags: 64 });

      const clientId = topicParts?.[0];
      const amount = topicParts?.[2] || "0.00";
      const exchangeInfo = getExchangeInfoFromTicket(interaction.channel);
      const fromTo = `${displayExchangeMethod(exchangeInfo.from)} TO ${displayExchangeMethod(exchangeInfo.to)}`;
      const legitText = `+rep ${interaction.user} Exchanged ${fromTo} ${formatCompactCurrency(amount, exchangeInfo.currency)}`;

      await sendLegitRequest(interaction, clientId, legitText);

      const syncedExchangeData = buildExchangeDataFromChannel(interaction.channel);
      if (syncedExchangeData) {
        void syncTicketEmbeds(interaction.channel, syncedExchangeData).catch(() => {});
      }

      // Statystyki, historia i rola Klient są aktualizowane dopiero po
      // faktycznym wysłaniu przez klienta wiadomości +rep na kanale LC.

      void (async () => {
        try {
        const sendTempPing = async (channelId) => {
          if (!clientId || !channelId) return;
          const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
          if (!channel?.isTextBased()) return;
          const msg = await channel.send({ content: `<@${clientId}>` }).catch(() => null);
          if (msg) setTimeout(() => msg.delete().catch(() => {}), 1000);
        };

        await sendTempPing(LEGIT_CHECK_CHANNEL_ID);
        await sendTempPing(REACTION_LEGIT_CHANNEL_ID);
        } catch (err) {
          console.log("LEGIT PING ERROR:", err);
        }
      })();

      return;
    }

    // =========================
    // CLOSE
    // =========================
    if (interaction.isButton() && interaction.customId === "close_ticket") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator może zamknąć ticket.`,
          flags: 64
        });
      }

      return interaction.reply({
        content: `${EMOJI.warning} Czy na pewno zamknąć ten ticket jako wykonany?`,
        components: [closeConfirmationButtons()],
        flags: 64
      });
    }

    if (interaction.isButton() && interaction.customId === "cancel_close_ticket") {
      return interaction.update({
        content: `${EMOJI.no} Anulowano zamykanie ticketa.`,
        components: []
      });
    }

    if (interaction.isButton() && interaction.customId === "confirm_close_ticket") {
      if (!interaction.member.roles.cache.has(REALIZATOR_ROLE_ID)) {
        return interaction.reply({
          content: `${EMOJI.warning} Tylko realizator może zamknąć ticket.`,
          flags: 64
        });
      }

      await interaction.update({
        content: `${EMOJI.lock} Ticket zostanie zamknięty za chwilę.`,
        components: []
      }).catch(() => {});

      setTimeout(() => {
        interaction.channel.delete("Ticket wykonany").catch(err => {
          console.error("TICKET DELETE ERROR:", err?.message || err);
        });
      }, 1200);
      return;
    }
    } catch (err) {
      console.error("TICKET INTERACTION ERROR:", err?.stack || err);
      const payload = {
        content: `${EMOJI.warning} Wystąpił błąd podczas obsługi ticketa. Spróbuj ponownie.`,
        flags: 64,
        components: []
      };

      if (interaction.deferred) {
        await interaction.editReply(payload).catch(() => {});
      } else if (interaction.replied) {
        await interaction.followUp(payload).catch(() => {});
      } else if (interaction.isRepliable()) {
        await interaction.reply(payload).catch(() => {});
      }
    }
  });
};
