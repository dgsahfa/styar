const BANNERS = Object.freeze({
  // Brak lokalnych plików graficznych. Wszystkie panele korzystają z linków Imgur.
  default: 'https://i.imgur.com/ICu3lch.png',
  verify: 'https://i.imgur.com/T34SqdM.png',
  tickets: 'https://i.imgur.com/lWi1BFH.png',
  calculator: 'https://i.imgur.com/MiKwRwQ.png',
  // Bezpośredni plik z albumu https://imgur.com/a/fbqushb.
  priceList: 'https://i.imgur.com/Ij0T70C.jpeg',
  rates: 'https://i.imgur.com/ICu3lch.png',
  customerPanel: 'https://i.imgur.com/qFq8znh.png',
  legit: 'https://i.imgur.com/sziuV5I.png',
  reactionLegit: 'https://i.imgur.com/z30rfvQ.png',
  opinions: 'https://i.imgur.com/SCD7yKx.png',
  rules: 'https://i.imgur.com/hrVNtLg.png',
  giveaway: 'https://i.imgur.com/skLYTng.png',
  lobby: 'https://i.imgur.com/T34SqdM.png'
});

function normalizeBannerKey(key) {
  return Object.prototype.hasOwnProperty.call(BANNERS, key) ? key : 'default';
}

function getBannerUrl(key = 'default') {
  return BANNERS[normalizeBannerKey(key)];
}

function bannerMeta(key = 'default') {
  const resolvedKey = normalizeBannerKey(key);
  return {
    key: resolvedKey,
    name: null,
    path: null,
    url: BANNERS[resolvedKey],
    exists: true,
    remote: true
  };
}

function bannerExists() {
  return true;
}

function payloadFromArgs(keyOrPayload, payloadMaybe) {
  return typeof keyOrPayload === 'string'
    ? (payloadMaybe || {})
    : (keyOrPayload || {});
}

// Zachowana zgodność ze starszymi modułami. Przy zdalnych obrazach
// nie trzeba dodawać plików do payloadu Discorda.
function withBanner(keyOrPayload, payloadMaybe) {
  return { ...payloadFromArgs(keyOrPayload, payloadMaybe) };
}

function prepareBannerEdit(message, payloadOrKey = {}, maybePayload) {
  void message;
  return { ...payloadFromArgs(payloadOrKey, maybePayload) };
}

function messageHasBanner() {
  return false;
}

const BANNER_NAME = null;
const BANNER_PATH = null;
const BANNER_URL = BANNERS.default;

module.exports = {
  BANNERS,
  BANNER_NAME,
  BANNER_PATH,
  BANNER_URL,
  bannerExists,
  bannerMeta,
  getBannerUrl,
  withBanner,
  messageHasBanner,
  prepareBannerEdit
};
