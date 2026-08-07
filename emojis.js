const EMOJI_DATA = Object.freeze({
  arrowRightAnimated: { id: '1531783232914325656', name: 'strzalki_prawo', animated: true },
  noAnimated: { id: '1531787149177786379', name: 'nie_animowane', animated: true },
  skrill: { id: '1531787166005465149', name: 'skrill', animated: false },
  yesAnimated: { id: '1531787118479802539', name: 'tak_animowane', animated: true },
  bitcoin: { id: '1531783031851978962', name: 'bitcoin', animated: false },
  crypto: { id: '1532135351177711846', name: 'crypto', animated: false },
  blik: { id: '1531787093829877860', name: 'blik', animated: false },
  boost: { id: '1531783014101684358', name: 'boost', animated: false },
  brawlStars: { id: '1532145196710760498', name: 'brawl_stars', animated: false },
  star: { id: '1531782993692070010', name: 'gwiazdka', animated: false },
  bot: { id: '1531782976600543232', name: 'bot', animated: false },
  settings: { id: '1531782955838734406', name: 'ustawienia', animated: false },
  chat: { id: '1531782938461470880', name: 'chat', animated: false },
  time: { id: '1531782924167418096', name: 'czas', animated: false },
  donation: { id: '1531782908774449323', name: 'donacja', animated: false },
  eth: { id: '1531782893867630782', name: 'eth', animated: false },
  facebook: { id: '1531782878252499064', name: 'facebook', animated: false },
  instagram: { id: '1531782857645887640', name: 'instagram', animated: false },
  calendar: { id: '1531782838469398558', name: 'kalendarz', animated: false },
  trash: { id: '1531782822589628597', name: 'kosz', animated: false },
  legit: { id: '1531782808354160861', name: 'legit', animated: false },
  ltc: { id: '1531787035701149859', name: 'ltc', animated: false },
  moneyAnimated: { id: '1531783276513988658', name: 'pieniadze', animated: true },
  people: { id: '1531782790209863710', name: 'ludzie', animated: false },
  thumbsDown: { id: '1531782772295729273', name: 'lapka_dol', animated: false },
  noCross: { id: '1531782756386865315', name: 'nie_krzyzyk', animated: false },
  fire: { id: '1531782741064941588', name: 'ogien', animated: false },
  announcements: { id: '1531782725114265641', name: 'ogloszenia', animated: false },
  owner: { id: '1531782709163327600', name: 'owner', animated: false },
  paint: { id: '1531782680478355637', name: 'pedzel', animated: false },
  pin: { id: '1531782665550958692', name: 'pinezka', animated: false },
  serverBoost: { id: '1531782649520062515', name: 'piorun', animated: false },
  plant: { id: '1531782632558301344', name: 'roslina', animated: false },
  notification: { id: '1531782612715045006', name: 'dzwonek', animated: false },
  question: { id: '1531782597108039771', name: 'pytanie', animated: false },
  rocket: { id: '1531782570126217276', name: 'rakieta', animated: false },
  spotify: { id: '1531782557308420406', name: 'spotify', animated: false },
  staff: { id: '1531782543022489741', name: 'staff', animated: false },
  steam: { id: '1531782528124457050', name: 'steam', animated: false },
  arrow: { id: '1531782511158362174', name: 'strzalka', animated: false },
  thumbsUp: { id: '1531782492846035005', name: 'lapka_gora', animated: false },
  tiktok: { id: '1531782476475924561', name: 'tiktok', animated: false },
  user: { id: '1531782458725498981', name: 'user', animated: false },
  exclamation: { id: '1531782439427375156', name: 'wykrzyknik', animated: false },
  youtube: { id: '1531782411682320417', name: 'youtube', animated: false },
  paypal: { id: '1531787060002816170', name: 'paypal', animated: false },
  psc: { id: '1532134536035434667', name: 'psc', animated: false },
  priceNotice: { id: '1442602216488702064', name: 'ceny', animated: false },
  exchange: { id: '1532046529349816552', name: 'exchange', animated: false },
  tmobile: { id: '1532059211591057492', name: 'tmobile', animated: false },
  spotifyStreaming: { id: '1532059312761868288', name: 'spotify', animated: false },
  netflixOffer: { id: '1532059341236994129', name: 'netflix', animated: false },
  hboMax: { id: '1532059372803592294', name: 'hbo', animated: false },
  disneyPlus: { id: '1532059393120800808', name: 'disney', animated: false },
  chatgptPlus: { id: '1532059409621192895', name: 'chatgpt', animated: false },
  nitroAnimated: { id: '1532059433973059684', name: 'nitro', animated: true },
  capcutPro: { id: '1532059459575222426', name: 'capcut', animated: false }
});

function emojiText(key) {
  const item = EMOJI_DATA[key];
  if (!item) throw new Error(`Nieznane emoji: ${key}`);
  return `<${item.animated ? 'a' : ''}:${item.name}:${item.id}>`;
}

function componentEmoji(key) {
  const item = EMOJI_DATA[key];
  if (!item) throw new Error(`Nieznane emoji komponentu: ${key}`);
  return { id: item.id, name: item.name, animated: item.animated };
}

const EMOJI = Object.freeze(
  Object.fromEntries(Object.keys(EMOJI_DATA).map(key => [key, emojiText(key)]))
);

module.exports = {
  EMOJI_DATA,
  EMOJI,
  emojiText,
  componentEmoji
};
