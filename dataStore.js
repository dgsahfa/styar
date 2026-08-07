const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');

const FILES = {
  customers: path.join(DATA_DIR, 'customers.json'),
  transactions: path.join(DATA_DIR, 'transactions.json'),
  invites: path.join(DATA_DIR, 'invites.json'),
  settings: path.join(DATA_DIR, 'settings.json')
};

const DEFAULTS = {
  customers: {},
  transactions: [],
  invites: {},
  settings: {
    legitCount: 0,
    legitCounterChannelId: '',
    legitCounterChannelPrefix: '│✅・legitˑcheck→',
    customerPanelChannelId: '1531472721064624174',
    panelMessages: {}
  }
};

// Starsze paczki używały kilku nazw (także z literówkami) i zapisywały dane
// obok index.js. Migracja scala je jednorazowo z katalogiem data — nigdy nie
// sumuje duplikatów.
const LEGACY_FILES = {
  customers: [
    path.join(__dirname, 'customers.json'),
    path.join(__dirname, 'customer.json'),
    path.join(__dirname, 'coustomer.json'),
    path.join(__dirname, 'coustumer.json'),
    path.join(__dirname, 'data_customers.json'),
    path.join(DATA_DIR, 'customer.json'),
    path.join(DATA_DIR, 'coustomer.json'),
    path.join(DATA_DIR, 'coustumer.json')
  ],
  transactions: [
    path.join(__dirname, 'transactions.json'),
    path.join(__dirname, 'transations.json'),
    path.join(__dirname, 'data_transactions.json'),
    path.join(DATA_DIR, 'transations.json')
  ],
  invites: [
    path.join(__dirname, 'invites.json'),
    path.join(__dirname, 'data_invites.json')
  ],
  settings: [
    path.join(__dirname, 'settings.json'),
    path.join(__dirname, 'data_settings.json')
  ]
};

const LEGACY_MIGRATION_VERSION = 3;
const memoryCache = new Map();
const pendingFlushTimers = new Map();
const lastWriteWarningAt = new Map();
let dataFilesReady = false;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalize(name, value) {
  if (name === 'transactions') {
    return Array.isArray(value) ? value : [];
  }

  if (name === 'settings') {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? {
          ...clone(DEFAULTS.settings),
          ...value
        }
      : clone(DEFAULTS.settings);
  }

  if (name === 'customers' || name === 'invites') {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value
      : clone(DEFAULTS[name]);
  }

  return value;
}

function assertStoreName(name) {
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) {
    throw new TypeError(`Unknown data store: ${name}`);
  }
}

function writeFileAtomically(name, value) {
  const tempFile = `${FILES[name]}.tmp`;

  try {
    fs.writeFileSync(
      tempFile,
      JSON.stringify(value, null, 2),
      'utf8'
    );

    fs.renameSync(tempFile, FILES[name]);
  } catch (error) {
    // ENOSPC może zostawić niepełny .tmp. Usuwamy tylko plik tymczasowy;
    // właściwy JSON pozostaje nietknięty.
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {}
    throw error;
  }
}

function warnWriteFailure(name, error) {
  const now = Date.now();
  const previous = Number(lastWriteWarningAt.get(name) || 0);
  if (now - previous < 60_000) return;
  lastWriteWarningAt.set(name, now);

  const code = error?.code ? ` (${error.code})` : '';
  console.error(
    `❌ DATA WRITE ERROR ${name}${code}: ${error?.message || error}. ` +
    'Dane pozostają w pamięci; bot ponowi zapis automatycznie.'
  );
}

function scheduleFlush(name, delay = 60_000) {
  if (pendingFlushTimers.has(name)) return;

  const timer = setTimeout(() => {
    pendingFlushTimers.delete(name);
    if (!memoryCache.has(name)) return;

    try {
      writeFileAtomically(name, memoryCache.get(name));
      lastWriteWarningAt.delete(name);
      console.log(`✅ DATA WRITE RETRY OK: ${name}.json`);
    } catch (error) {
      warnWriteFailure(name, error);
      scheduleFlush(name, 60_000);
    }
  }, Math.max(1000, Number(delay) || 60_000));

  timer.unref?.();
  pendingFlushTimers.set(name, timer);
}

function persistSafely(name, value) {
  const normalized = normalize(name, value);
  memoryCache.set(name, clone(normalized));

  try {
    writeFileAtomically(name, normalized);
    const pending = pendingFlushTimers.get(name);
    if (pending) clearTimeout(pending);
    pendingFlushTimers.delete(name);
    lastWriteWarningAt.delete(name);
    return true;
  } catch (error) {
    warnWriteFailure(name, error);
    scheduleFlush(name);
    return false;
  }
}

function readJsonFile(file, fallback) {
  try {
    const content = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(content);
  } catch (error) {
    if (fs.existsSync(file)) {
      console.error(`❌ DATA JSON ERROR (${path.basename(file)}):`, error?.message || error);
    }
    return clone(fallback);
  }
}

function earliestDate(first, second) {
  if (!first) return second || null;
  if (!second) return first || null;
  return new Date(first).getTime() <= new Date(second).getTime() ? first : second;
}

function latestDate(first, second) {
  if (!first) return second || null;
  if (!second) return first || null;
  return new Date(first).getTime() >= new Date(second).getTime() ? first : second;
}

function mergeCustomers(baseValue, incomingValue) {
  const base = normalize('customers', baseValue);
  const incoming = normalize('customers', incomingValue);
  const merged = clone(base);

  for (const [userId, candidate] of Object.entries(incoming)) {
    if (!isRecord(candidate)) continue;
    const current = isRecord(merged[userId]) ? merged[userId] : {};
    merged[userId] = {
      ...candidate,
      ...current,
      userId: String(current.userId || candidate.userId || userId),
      spent: Math.max(Number(current.spent || 0), Number(candidate.spent || 0)),
      transactions: Math.max(
        Number(current.transactions || 0),
        Number(candidate.transactions || 0)
      ),
      firstPurchaseAt: earliestDate(current.firstPurchaseAt, candidate.firstPurchaseAt),
      lastPurchaseAt: latestDate(current.lastPurchaseAt, candidate.lastPurchaseAt)
    };
  }

  return merged;
}

function transactionKey(transaction, index) {
  if (transaction?.messageId) return `message:${transaction.messageId}`;
  return [
    'legacy',
    transaction?.userId || '',
    transaction?.createdAt || transaction?.confirmedAt || '',
    Number(transaction?.amount || 0),
    transaction?.description || '',
    index
  ].join('|');
}

function mergeTransactions(baseValue, incomingValue) {
  const base = normalize('transactions', baseValue);
  const incoming = normalize('transactions', incomingValue);
  const merged = new Map();

  incoming.forEach((transaction, index) => {
    if (!isRecord(transaction)) return;
    merged.set(transactionKey(transaction, index), clone(transaction));
  });

  base.forEach((transaction, index) => {
    if (!isRecord(transaction)) return;
    const key = transactionKey(transaction, index);
    merged.set(key, {
      ...(merged.get(key) || {}),
      ...clone(transaction)
    });
  });

  return [...merged.values()].sort((a, b) =>
    new Date(a.createdAt || a.confirmedAt || 0).getTime() -
    new Date(b.createdAt || b.confirmedAt || 0).getTime()
  );
}

function mergeNestedRecords(incomingValue, baseValue) {
  const incoming = isRecord(incomingValue) ? incomingValue : {};
  const base = isRecord(baseValue) ? baseValue : {};
  const result = clone(incoming);

  for (const [groupId, groupValue] of Object.entries(base)) {
    if (isRecord(groupValue)) {
      result[groupId] = {
        ...(isRecord(result[groupId]) ? result[groupId] : {}),
        ...clone(groupValue)
      };
    } else {
      result[groupId] = clone(groupValue);
    }
  }

  return result;
}

function mergeInviteCodeOwners(incomingValue, baseValue) {
  const incoming = isRecord(incomingValue) ? incomingValue : {};
  const base = isRecord(baseValue) ? baseValue : {};
  const result = {};
  const guildIds = new Set([...Object.keys(incoming), ...Object.keys(base)]);

  for (const guildId of guildIds) {
    result[guildId] = {};
    const incomingGuild = isRecord(incoming[guildId]) ? incoming[guildId] : {};
    const baseGuild = isRecord(base[guildId]) ? base[guildId] : {};
    const codes = new Set([...Object.keys(incomingGuild), ...Object.keys(baseGuild)]);

    for (const code of codes) {
      const first = incomingGuild[code];
      const second = baseGuild[code];
      if (!first) {
        result[guildId][code] = clone(second);
        continue;
      }
      if (!second) {
        result[guildId][code] = clone(first);
        continue;
      }

      const firstTime = new Date(first.updatedAt || first.createdAt || 0).getTime();
      const secondTime = new Date(second.updatedAt || second.createdAt || 0).getTime();
      result[guildId][code] = clone(secondTime >= firstTime ? second : first);
    }
  }

  return result;
}

function mergeInvites(baseValue, incomingValue) {
  const base = ensureInviteMetadata(normalize('invites', baseValue));
  const incoming = ensureInviteMetadata(normalize('invites', incomingValue));
  const merged = {};
  const guildIds = new Set([
    ...Object.keys(incoming).filter(key => !key.startsWith('_')),
    ...Object.keys(base).filter(key => !key.startsWith('_'))
  ]);

  for (const guildId of guildIds) {
    const incomingGuild = isRecord(incoming[guildId]) ? incoming[guildId] : {};
    const baseGuild = isRecord(base[guildId]) ? base[guildId] : {};
    merged[guildId] = {};
    const inviterIds = new Set([...Object.keys(incomingGuild), ...Object.keys(baseGuild)]);
    for (const inviterId of inviterIds) {
      merged[guildId][inviterId] = Math.max(
        0,
        Number(incomingGuild[inviterId] || 0),
        Number(baseGuild[inviterId] || 0)
      );
    }
  }

  merged._memberInviters = mergeNestedRecords(
    incoming._memberInviters,
    base._memberInviters
  );
  merged._inviteCodeOwners = mergeInviteCodeOwners(
    incoming._inviteCodeOwners,
    base._inviteCodeOwners
  );
  merged._importedMessages = {
    ...(isRecord(incoming._importedMessages) ? incoming._importedMessages : {}),
    ...(isRecord(base._importedMessages) ? base._importedMessages : {})
  };

  // Liczby wynikające z unikalnych zaproszonych osób są dolną granicą. Dzięki
  // temu import embedów nigdy nie doda ponownie tych samych 16 osób.
  for (const [guildId, members] of Object.entries(merged._memberInviters)) {
    if (!isRecord(members)) continue;
    merged[guildId] ||= {};
    const uniqueCounts = {};
    for (const attribution of Object.values(members)) {
      const inviterId = String(attribution?.inviterId || '');
      if (!inviterId) continue;
      uniqueCounts[inviterId] = Number(uniqueCounts[inviterId] || 0) + 1;
    }
    for (const [inviterId, count] of Object.entries(uniqueCounts)) {
      merged[guildId][inviterId] = Math.max(
        Number(merged[guildId][inviterId] || 0),
        count
      );
    }
  }

  return merged;
}

function newerSnowflake(first, second) {
  const a = String(first || '');
  const b = String(second || '');
  if (!a) return b || null;
  if (!b) return a || null;
  try {
    return BigInt(a) >= BigInt(b) ? a : b;
  } catch {
    return a;
  }
}

function mergeSettings(baseValue, incomingValue) {
  const base = normalize('settings', baseValue);
  const incoming = normalize('settings', incomingValue);
  const merged = {
    ...clone(incoming),
    ...clone(base)
  };

  const panelKeys = new Set([
    ...Object.keys(incoming.panelMessages || {}),
    ...Object.keys(base.panelMessages || {})
  ]);
  merged.panelMessages = {};
  for (const key of panelKeys) {
    merged.panelMessages[key] = newerSnowflake(
      base.panelMessages?.[key],
      incoming.panelMessages?.[key]
    );
  }

  const incomingPoll = isRecord(incoming.reactionLegitPoll)
    ? incoming.reactionLegitPoll
    : {};
  const basePoll = isRecord(base.reactionLegitPoll)
    ? base.reactionLegitPoll
    : {};
  if (Object.keys(incomingPoll).length || Object.keys(basePoll).length) {
    const userVotes = {
      ...(isRecord(incomingPoll.userVotes) ? incomingPoll.userVotes : {}),
      ...(isRecord(basePoll.userVotes) ? basePoll.userVotes : {})
    };
    merged.reactionLegitPoll = {
      ...clone(incomingPoll),
      ...clone(basePoll),
      yesVotes: Math.max(Number(incomingPoll.yesVotes || 0), Number(basePoll.yesVotes || 0)),
      noVotes: Math.max(Number(incomingPoll.noVotes || 0), Number(basePoll.noVotes || 0)),
      totalSelections: Math.max(
        Number(incomingPoll.totalSelections || 0),
        Number(basePoll.totalSelections || 0),
        Object.keys(userVotes).length
      ),
      userVotes
    };
  }

  const incomingOpinion = isRecord(incoming.opinionCounter) ? incoming.opinionCounter : {};
  const baseOpinion = isRecord(base.opinionCounter) ? base.opinionCounter : {};
  if (Object.keys(incomingOpinion).length || Object.keys(baseOpinion).length) {
    const messageIds = [...new Set([
      ...(Array.isArray(incomingOpinion.messageIds) ? incomingOpinion.messageIds : []),
      ...(Array.isArray(baseOpinion.messageIds) ? baseOpinion.messageIds : [])
    ].map(String).filter(Boolean))];
    merged.opinionCounter = {
      ...clone(incomingOpinion),
      ...clone(baseOpinion),
      count: Math.max(
        Number(incomingOpinion.count || 0),
        Number(baseOpinion.count || 0),
        messageIds.length
      ),
      messageIds
    };
  }

  merged.legitCount = Math.max(
    Number(incoming.legitCount || 0),
    Number(base.legitCount || 0)
  );
  merged._dataMigrations = {
    ...(isRecord(incoming._dataMigrations) ? incoming._dataMigrations : {}),
    ...(isRecord(base._dataMigrations) ? base._dataMigrations : {})
  };
  return merged;
}

function mergeStore(name, base, incoming) {
  if (name === 'customers') return mergeCustomers(base, incoming);
  if (name === 'transactions') return mergeTransactions(base, incoming);
  if (name === 'invites') return mergeInvites(base, incoming);
  if (name === 'settings') return mergeSettings(base, incoming);
  return normalize(name, base);
}

function migrateLegacyFiles() {
  const current = {};
  for (const [name, file] of Object.entries(FILES)) {
    current[name] = normalize(name, readJsonFile(file, DEFAULTS[name]));
  }

  const completedVersion = Number(
    current.settings?._dataMigrations?.legacyMergeVersion || 0
  );
  if (completedVersion >= LEGACY_MIGRATION_VERSION) {
    for (const [name, value] of Object.entries(current)) {
      memoryCache.set(name, clone(value));
    }
    return;
  }

  const sources = [];
  for (const name of Object.keys(FILES)) {
    let merged = current[name];
    for (const legacyFile of LEGACY_FILES[name] || []) {
      if (!fs.existsSync(legacyFile)) continue;
      const parsed = readJsonFile(legacyFile, DEFAULTS[name]);
      merged = mergeStore(name, merged, parsed);
      sources.push(path.relative(__dirname, legacyFile) || path.basename(legacyFile));
    }
    current[name] = normalize(name, merged);
  }

  current.settings._dataMigrations = {
    ...(current.settings._dataMigrations || {}),
    legacyMergeVersion: LEGACY_MIGRATION_VERSION,
    legacyMergeAt: new Date().toISOString(),
    legacySources: [...new Set(sources)]
  };

  for (const [name, value] of Object.entries(current)) {
    persistSafely(name, value);
  }
  console.log(`✅ DATA MIGRATION: scalono ${new Set(sources).size} starszych plików bez duplikatów.`);
}

function ensureDataFiles() {
  if (dataFilesReady) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  for (const [key, file] of Object.entries(FILES)) {
    if (fs.existsSync(file)) {
      continue;
    }

    const legacyFile = (LEGACY_FILES[key] || []).find(candidate => fs.existsSync(candidate));

    if (legacyFile && fs.existsSync(legacyFile)) {
      fs.copyFileSync(legacyFile, file);
    } else {
      fs.writeFileSync(
        file,
        JSON.stringify(DEFAULTS[key], null, 2),
        'utf8'
      );
    }
  }

  // Ustawiamy flagę przed migracją, aby ewentualny retry zapisu nie wywołał
  // ponownie inicjalizacji w tej samej instancji procesu.
  dataFilesReady = true;
  migrateLegacyFiles();
}

function read(name) {
  assertStoreName(name);
  ensureDataFiles();

  if (memoryCache.has(name)) {
    return clone(memoryCache.get(name));
  }

  try {
    const fileContent = fs.readFileSync(FILES[name], 'utf8');
    const parsed = JSON.parse(fileContent);
    const normalized = normalize(name, parsed);

    // Naprawiamy automatycznie pliki zapisane w złym formacie,
    // np. transactions.json zawierający {} zamiast [].
    if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
      persistSafely(name, normalized);
    } else {
      memoryCache.set(name, clone(normalized));
    }

    return clone(normalized);
  } catch (error) {
    console.error(`DATA READ ERROR (${name}):`, error);
    return clone(DEFAULTS[name]);
  }
}

function write(name, value) {
  assertStoreName(name);
  ensureDataFiles();

  const normalized = normalize(name, value);
  persistSafely(name, normalized);

  return clone(normalized);
}

function getCustomer(userId) {
  const customers = read('customers');

  return customers[userId] || {
    userId,
    spent: 0,
    transactions: 0,
    firstPurchaseAt: null,
    lastPurchaseAt: null
  };
}

function recordTransaction({
  userId,
  amount,
  type,
  description,
  channelId,
  moderatorId,
  currency = 'PLN'
}) {
  const numericAmount = Number(amount) || 0;
  const transactions = read('transactions');

  const duplicate = transactions.find(
    transaction =>
      transaction.channelId === channelId &&
      transaction.status === 'pending_rep'
  );

  if (duplicate) {
    return {
      transaction: duplicate,
      created: false
    };
  }

  const now = new Date().toISOString();

  const transaction = {
    userId,
    amount: numericAmount,
    currency,
    type: type || 'transaction',
    description: description || type || 'Transakcja',
    channelId,
    moderatorId,
    createdAt: now,
    status: 'pending_rep',
    confirmedAt: null
  };

  transactions.push(transaction);
  write('transactions', transactions);

  // Samo przygotowanie legit checka nie jest jeszcze transakcją klienta.
  // Statystyki zostaną zwiększone dopiero po zapisaniu faktycznej wiadomości +rep.
  return {
    transaction,
    created: true
  };
}

function importLegitTransaction({
  messageId,
  userId,
  amount,
  description,
  channelId,
  createdAt,
  source = 'legit_history'
}) {
  if (!messageId || !userId) {
    return {
      created: false,
      reason: 'missing_data'
    };
  }

  const transactions = read('transactions');

  const duplicate = transactions.find(
    transaction => transaction.messageId === messageId
  );

  if (duplicate) {
    return {
      transaction: duplicate,
      created: false,
      reason: 'duplicate'
    };
  }

  const numericAmount = Number(amount) || 0;
  const timestamp = createdAt || new Date().toISOString();

  const transaction = {
    messageId,
    userId,
    amount: numericAmount,
    currency: 'PLN',
    type: 'legit_check',
    description: description || 'Legit check',
    channelId,
    moderatorId: null,
    createdAt: timestamp,
    status: 'confirmed',
    confirmedAt: timestamp,
    source
  };

  transactions.push(transaction);
  write('transactions', transactions);

  const customers = read('customers');

  const customer = customers[userId] || {
    userId,
    spent: 0,
    transactions: 0,
    firstPurchaseAt: timestamp,
    lastPurchaseAt: timestamp
  };

  customer.spent =
    Number(customer.spent || 0) + numericAmount;

  customer.transactions =
    Number(customer.transactions || 0) + 1;

  if (
    !customer.firstPurchaseAt ||
    new Date(timestamp) < new Date(customer.firstPurchaseAt)
  ) {
    customer.firstPurchaseAt = timestamp;
  }

  if (
    !customer.lastPurchaseAt ||
    new Date(timestamp) > new Date(customer.lastPurchaseAt)
  ) {
    customer.lastPurchaseAt = timestamp;
  }

  customers[userId] = customer;

  write('customers', customers);

  return {
    transaction,
    customer,
    created: true
  };
}

function confirmLatestPendingTransaction(
  userId,
  messageData = {}
) {
  const transactions = read('transactions');

  // Każda wiadomość +rep ma własne messageId.
  // Jeśli wiadomość została już zapisana, nie naliczamy jej drugi raz.
  if (messageData.messageId) {
    const alreadyProcessed = transactions.find(
      transaction =>
        transaction.messageId === messageData.messageId
    );

    if (alreadyProcessed) {
      return alreadyProcessed;
    }
  }

  for (
    let index = transactions.length - 1;
    index >= 0;
    index -= 1
  ) {
    const transaction = transactions[index];

    if (
      transaction.userId === userId &&
      transaction.status === 'pending_rep'
    ) {
      const confirmedAt =
        messageData.createdAt || new Date().toISOString();

      transaction.status = 'confirmed';
      transaction.confirmedAt = confirmedAt;

      transaction.messageId =
        messageData.messageId ||
        transaction.messageId ||
        null;

      transaction.legitChannelId =
        messageData.channelId ||
        transaction.legitChannelId ||
        null;

      transaction.legitContent =
        messageData.content ||
        transaction.legitContent ||
        null;

      transaction.source =
        messageData.source ||
        transaction.source ||
        'legit_live';

      write('transactions', transactions);

      return transaction;
    }
  }

  return null;
}

function rebuildCustomersFromTransactions() {
  const transactions = read('transactions');
  const customers = {};

  for (const transaction of transactions) {
    if (!transaction?.userId || transaction.status !== 'confirmed') {
      continue;
    }

    const timestamp =
      transaction.confirmedAt ||
      transaction.createdAt ||
      new Date().toISOString();

    const customer = customers[transaction.userId] || {
      userId: transaction.userId,
      spent: 0,
      transactions: 0,
      firstPurchaseAt: timestamp,
      lastPurchaseAt: timestamp
    };

    customer.spent =
      Number(customer.spent || 0) +
      (Number(transaction.amount) || 0);

    customer.transactions =
      Number(customer.transactions || 0) + 1;

    if (
      !customer.firstPurchaseAt ||
      new Date(timestamp) <
        new Date(customer.firstPurchaseAt)
    ) {
      customer.firstPurchaseAt = timestamp;
    }

    if (
      !customer.lastPurchaseAt ||
      new Date(timestamp) >
        new Date(customer.lastPurchaseAt)
    ) {
      customer.lastPurchaseAt = timestamp;
    }

    customers[transaction.userId] = customer;
  }

  write('customers', customers);

  return customers;
}

function removeLegitTransactionByMessageId(messageId) {
  if (!messageId) {
    return {
      removed: false,
      reason: 'missing_message_id'
    };
  }

  const transactions = read('transactions');

  const transactionIndex = transactions.findIndex(
    transaction => transaction.messageId === messageId
  );

  if (transactionIndex === -1) {
    return {
      removed: false,
      reason: 'not_found'
    };
  }

  const [transaction] = transactions.splice(
    transactionIndex,
    1
  );

  write('transactions', transactions);
  rebuildCustomersFromTransactions();

  return {
    removed: true,
    transaction
  };
}

function updateLegitTransactionByMessageId(
  messageId,
  changes = {}
) {
  if (!messageId) {
    return {
      updated: false,
      reason: 'missing_message_id'
    };
  }

  const transactions = read('transactions');

  const transaction = transactions.find(
    item => item.messageId === messageId
  );

  if (!transaction) {
    return {
      updated: false,
      reason: 'not_found'
    };
  }

  if (changes.amount !== undefined) {
    transaction.amount = Number(changes.amount) || 0;
  }

  if (changes.description !== undefined) {
    transaction.description =
      changes.description || 'Legit check';
  }

  if (changes.content !== undefined) {
    transaction.legitContent = changes.content;
  }

  transaction.updatedAt = new Date().toISOString();

  write('transactions', transactions);
  rebuildCustomersFromTransactions();

  return {
    updated: true,
    transaction
  };
}

function setLegitCount(value) {
  const settings = read('settings');

  settings.legitCount = Math.max(
    0,
    Number(value) || 0
  );

  write('settings', settings);

  return settings.legitCount;
}

function incrementLegitCount() {
  const settings = read('settings');

  return setLegitCount(
    Number(settings.legitCount || 0) + 1
  );
}

function getPanelMessageId(panelKey) {
  const key = String(panelKey || '').trim();
  if (!key) return null;

  const settings = read('settings');
  const messageId = settings.panelMessages?.[key];

  return messageId ? String(messageId) : null;
}

function setPanelMessageId(panelKey, messageId) {
  const key = String(panelKey || '').trim();
  const id = String(messageId || '').trim();
  if (!key || !id) return null;

  const settings = read('settings');
  settings.panelMessages =
    settings.panelMessages && typeof settings.panelMessages === 'object' && !Array.isArray(settings.panelMessages)
      ? settings.panelMessages
      : {};
  settings.panelMessages[key] = id;

  write('settings', settings);
  return id;
}

function deletePanelMessageId(panelKey) {
  const key = String(panelKey || '').trim();
  if (!key) return false;

  const settings = read('settings');
  if (!settings.panelMessages || !Object.prototype.hasOwnProperty.call(settings.panelMessages, key)) {
    return false;
  }

  delete settings.panelMessages[key];
  write('settings', settings);
  return true;
}

function getInviteCount(guildId, userId) {
  const invites = read('invites');

  return Number(
    invites?.[guildId]?.[userId] || 0
  );
}

function setInviteCount(guildId, userId, value) {
  const invites = read('invites');

  invites[guildId] ||= {};

  invites[guildId][userId] = Math.max(
    0,
    Number(value) || 0
  );

  write('invites', invites);

  return invites[guildId][userId];
}

function addInviteCount(
  guildId,
  userId,
  amount = 1
) {
  const currentInviteCount =
    getInviteCount(guildId, userId);

  return setInviteCount(
    guildId,
    userId,
    currentInviteCount + Number(amount || 0)
  );
}

function isRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function ensureInviteMetadata(invites) {
  if (!isRecord(invites._memberInviters)) {
    invites._memberInviters = {};
  }

  if (!isRecord(invites._inviteCodeOwners)) {
    invites._inviteCodeOwners = {};
  }

  if (!isRecord(invites._importedMessages)) {
    invites._importedMessages = {};
  }

  return invites;
}

function setInviteCodeOwner(guildId, inviteCode, inviterId) {
  const guildKey = String(guildId || '').trim();
  const code = String(inviteCode || '').trim();
  const ownerId = String(inviterId || '').trim();

  if (!guildKey || !code || !ownerId) return null;

  const invites = ensureInviteMetadata(read('invites'));
  if (!isRecord(invites._inviteCodeOwners[guildKey])) {
    invites._inviteCodeOwners[guildKey] = {};
  }

  const now = new Date().toISOString();
  const previous = invites._inviteCodeOwners[guildKey][code];

  invites._inviteCodeOwners[guildKey][code] = {
    inviterId: ownerId,
    createdAt: previous?.createdAt || now,
    updatedAt: now
  };

  write('invites', invites);
  return ownerId;
}

function getInviteCodeOwner(guildId, inviteCode) {
  const guildKey = String(guildId || '').trim();
  const code = String(inviteCode || '').trim();
  if (!guildKey || !code) return null;

  const invites = read('invites');
  const record = invites?._inviteCodeOwners?.[guildKey]?.[code];

  return record?.inviterId ? String(record.inviterId) : null;
}

function getInviterForMember(guildId, memberId) {
  const guildKey = String(guildId || '').trim();
  const joinedMemberId = String(memberId || '').trim();
  if (!guildKey || !joinedMemberId) return null;

  const invites = read('invites');
  const record = invites?._memberInviters?.[guildKey]?.[joinedMemberId];

  return record?.inviterId ? { ...record } : null;
}

function recordInviteJoin({
  guildId,
  memberId,
  inviterId,
  inviteCode = null,
  joinedAt = null
}) {
  const guildKey = String(guildId || '').trim();
  const joinedMemberId = String(memberId || '').trim();
  const ownerId = String(inviterId || '').trim();
  const code = String(inviteCode || '').trim() || null;

  if (!guildKey || !joinedMemberId || !ownerId) {
    return { recorded: false, reason: 'missing_data', total: 0 };
  }

  const invites = ensureInviteMetadata(read('invites'));
  if (!isRecord(invites[guildKey])) invites[guildKey] = {};
  if (!isRecord(invites._memberInviters[guildKey])) {
    invites._memberInviters[guildKey] = {};
  }

  const existing = invites._memberInviters[guildKey][joinedMemberId];
  if (existing) {
    return {
      recorded: false,
      reason: 'duplicate_member',
      total: Number(invites[guildKey][existing.inviterId] || 0),
      attribution: { ...existing }
    };
  }

  const total = Math.max(0, Number(invites[guildKey][ownerId] || 0) + 1);
  const timestamp = joinedAt || new Date().toISOString();

  invites[guildKey][ownerId] = total;
  invites._memberInviters[guildKey][joinedMemberId] = {
    inviterId: ownerId,
    inviteCode: code,
    joinedAt: timestamp
  };

  if (code) {
    if (!isRecord(invites._inviteCodeOwners[guildKey])) {
      invites._inviteCodeOwners[guildKey] = {};
    }
    const previous = invites._inviteCodeOwners[guildKey][code];
    invites._inviteCodeOwners[guildKey][code] = {
      inviterId: ownerId,
      createdAt: previous?.createdAt || timestamp,
      updatedAt: new Date().toISOString()
    };
  }

  write('invites', invites);

  return {
    recorded: true,
    total,
    attribution: { ...invites._memberInviters[guildKey][joinedMemberId] }
  };
}

function importInviteLogs(records = []) {
  const sourceRecords = Array.isArray(records) ? records : [];
  const invites = ensureInviteMetadata(read('invites'));
  const affected = new Set();
  let imported = 0;
  let skipped = 0;
  let conflicts = 0;

  for (const record of sourceRecords) {
    const guildId = String(record?.guildId || '').trim();
    const messageId = String(record?.messageId || '').trim();
    const inviterId = String(record?.inviterId || '').trim();
    const memberId = String(record?.memberId || '').trim();
    const inviteCode = String(record?.inviteCode || '').trim();

    if (!guildId || !messageId || !inviterId) {
      skipped += 1;
      continue;
    }

    if (invites._importedMessages[messageId]) {
      skipped += 1;
      continue;
    }

    if (!isRecord(invites[guildId])) invites[guildId] = {};
    if (!isRecord(invites._memberInviters[guildId])) {
      invites._memberInviters[guildId] = {};
    }
    if (!isRecord(invites._inviteCodeOwners[guildId])) {
      invites._inviteCodeOwners[guildId] = {};
    }

    let attributionAdded = false;
    let attributionConflict = false;
    if (memberId) {
      const previousAttribution = invites._memberInviters[guildId][memberId];
      if (!previousAttribution) {
        invites._memberInviters[guildId][memberId] = {
          inviterId,
          inviteCode: inviteCode || null,
          joinedAt: record.joinedAt || new Date().toISOString()
        };
        attributionAdded = true;
      } else if (String(previousAttribution.inviterId || '') !== inviterId) {
        // Jedna osoba może być przypisana tylko do jednego zapraszającego.
        // Log oznaczamy jako przetworzony, ale nie naliczamy go drugi raz.
        conflicts += 1;
        attributionConflict = true;
      } else if (inviteCode && !previousAttribution.inviteCode) {
        previousAttribution.inviteCode = inviteCode;
      }
    }

    if (inviteCode && !attributionConflict) {
      const previousOwner = invites._inviteCodeOwners[guildId][inviteCode];
      if (!previousOwner || String(previousOwner.inviterId || '') === inviterId) {
        invites._inviteCodeOwners[guildId][inviteCode] = {
          inviterId,
          createdAt: previousOwner?.createdAt || record.joinedAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
      }
    }

    const current = Math.max(0, Number(invites[guildId][inviterId] || 0));
    const parsedTotal =
      record.total === null || record.total === undefined
        ? null
        : Math.max(0, Number(record.total) || 0);

    // Bez sumy z embeda nie zwiększamy ślepo licznika. Ostateczna wartość
    // zostanie wyliczona z unikalnych memberId po przetworzeniu całej partii.
    invites[guildId][inviterId] = parsedTotal === null || attributionConflict
      ? current
      : Math.max(current, parsedTotal);

    invites._importedMessages[messageId] = {
      guildId,
      inviterId,
      memberId: memberId || null,
      inviteCode: inviteCode || null,
      attributionAdded,
      importedAt: new Date().toISOString()
    };
    affected.add(`${guildId}:${inviterId}`);
    imported += 1;
  }

  // Stan końcowy = max(zapisany licznik, liczba z embeda, liczba unikalnych
  // zaproszonych osób). Dzięki temu historia tylko uzupełnia dane 7/7/1/1.
  const uniqueCounts = new Map();
  for (const [guildId, memberRecords] of Object.entries(invites._memberInviters)) {
    if (!isRecord(memberRecords)) continue;
    for (const attribution of Object.values(memberRecords)) {
      const inviterId = String(attribution?.inviterId || '').trim();
      if (!inviterId) continue;
      const key = `${guildId}:${inviterId}`;
      uniqueCounts.set(key, Number(uniqueCounts.get(key) || 0) + 1);
    }
  }

  for (const [key, uniqueCount] of uniqueCounts) {
    const separator = key.indexOf(':');
    const guildId = key.slice(0, separator);
    const inviterId = key.slice(separator + 1);
    invites[guildId] ||= {};
    invites[guildId][inviterId] = Math.max(
      Number(invites[guildId][inviterId] || 0),
      uniqueCount
    );
    affected.add(key);
  }

  if (imported > 0) write('invites', invites);

  return {
    imported,
    skipped,
    conflicts,
    affected: [...affected].map(key => {
      const separator = key.indexOf(':');
      const guildId = key.slice(0, separator);
      const inviterId = key.slice(separator + 1);
      return {
        guildId,
        inviterId,
        total: Number(invites[guildId]?.[inviterId] || 0)
      };
    })
  };
}

function importInviteLog(record) {
  const result = importInviteLogs([record]);
  const affected = result.affected[0];
  return {
    imported: result.imported > 0,
    reason: result.imported > 0 ? null : 'duplicate_or_missing',
    total: Number(affected?.total || 0),
    conflicts: result.conflicts
  };
}

function getInviteLeaderboard(guildId, limit = 10) {
  const invites = read('invites');
  const guildInvites = isRecord(invites?.[guildId]) ? invites[guildId] : {};
  return Object.entries(guildInvites)
    .map(([userId, count]) => ({
      userId: String(userId),
      invites: Math.max(0, Number(count) || 0)
    }))
    .filter(entry => entry.invites > 0)
    .sort((a, b) => b.invites - a.invites || a.userId.localeCompare(b.userId))
    .slice(0, Math.max(1, Number(limit) || 10));
}

module.exports = {
  ensureDataFiles,
  read,
  write,
  getCustomer,
  recordTransaction,
  importLegitTransaction,
  confirmLatestPendingTransaction,
  rebuildCustomersFromTransactions,
  removeLegitTransactionByMessageId,
  updateLegitTransactionByMessageId,
  setLegitCount,
  incrementLegitCount,
  getPanelMessageId,
  setPanelMessageId,
  deletePanelMessageId,
  getInviteCount,
  setInviteCount,
  addInviteCount,
  setInviteCodeOwner,
  getInviteCodeOwner,
  getInviterForMember,
  recordInviteJoin,
  importInviteLog,
  importInviteLogs,
  getInviteLeaderboard
};
