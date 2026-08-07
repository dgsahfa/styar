const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags
} = require('discord.js');

const DEFAULT_ACCENT = 0xffd100;

const SERVER_EMOJI = Object.freeze({
  title: '<:dzwonek:1531782612715045006>',
  footer: '<:bot:1531782976600543232>',
  star: '<:gwiazdka:1531782993692070010>',
  ticket: '<:chat:1531782938461470880>',
  money: '<a:pieniadze:1531783276513988658>',
  rules: '<:ogloszenia:1531782725114265641>',
  verify: '<:legit:1531782808354160861>',
  calculator: '<:ustawienia:1531782955838734406>',
  giveaway: '<:rakieta:1531782570126217276>',
  shop: '<:donacja:1531782908774449323>'
});

function panelTitle(text, emoji = SERVER_EMOJI.title) {
  return `## ${emoji} ︲ \`${String(text)}\``;
}

function panelFooter(text = '© 2026 Flash Shop') {
  return `-# ${SERVER_EMOJI.footer} ${String(text)}`;
}

function addText(container, content) {
  if (!content) return;
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(String(content))
  );
}

function addSeparator(container) {
  container.addSeparatorComponents(new SeparatorBuilder());
}

function addBanner(container, bannerUrl) {
  if (!bannerUrl) return;
  container.addMediaGalleryComponents(
    new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(String(bannerUrl))
    )
  );
}

function normalizeAccentColor(value) {
  if (Number.isInteger(value) && value >= 0 && value <= 0xffffff) {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().replace(/^#/, '').replace(/^0x/i, '');
    if (/^[0-9a-f]{6}$/i.test(normalized)) {
      return Number.parseInt(normalized, 16);
    }
  }

  return DEFAULT_ACCENT;
}

/**
 * Buduje duży panel Discord Components V2.
 * Nie używa embedów, więc grafika i tekst zajmują pełną szerokość kontenera.
 */
function buildV2Panel({
  accentColor = DEFAULT_ACCENT,
  bannerUrl,
  title,
  description,
  notice,
  rows = [],
  footer,
  bannerFirst = false,
  bannerAfterRows = false
} = {}) {
  const container = new ContainerBuilder().setAccentColor(normalizeAccentColor(accentColor));

  if (bannerFirst && bannerUrl) {
    addBanner(container, bannerUrl);
    addSeparator(container);
  }

  addText(container, title);

  if (title && (description || notice || bannerUrl || (Array.isArray(rows) && rows.length) || footer)) {
    addSeparator(container);
  }

  addText(container, description);

  if (notice) {
    addSeparator(container);
    addText(container, notice);
  }

  if (!bannerFirst && bannerUrl && !bannerAfterRows) {
    addSeparator(container);
    addBanner(container, bannerUrl);
  }

  const usableRows = Array.isArray(rows) ? rows.filter(Boolean) : [];
  if (usableRows.length) {
    addSeparator(container);
    for (const row of usableRows) {
      container.addActionRowComponents(row);
    }
  }

  if (!bannerFirst && bannerUrl && bannerAfterRows) {
    addSeparator(container);
    addBanner(container, bannerUrl);
  }

  if (footer) {
    addSeparator(container);
    addText(container, footer);
  }

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container]
  };
}

function walkComponents(components, visitor) {
  for (const component of components || []) {
    if (!component) continue;
    visitor(component);

    const nested =
      component.components ||
      component.items ||
      component.data?.components ||
      component.data?.items ||
      [];

    if (Array.isArray(nested) || typeof nested?.values === 'function') {
      walkComponents(
        Array.isArray(nested) ? nested : [...nested.values()],
        visitor
      );
    }
  }
}

function componentCustomId(component) {
  return (
    component?.customId ||
    component?.custom_id ||
    component?.data?.custom_id ||
    null
  );
}

function findComponentByCustomId(message, customId) {
  let found = null;
  walkComponents(message?.components || [], component => {
    if (!found && String(componentCustomId(component) || '') === String(customId)) {
      found = component;
    }
  });
  return found;
}

function messageComponentText(message) {
  const chunks = [];
  walkComponents(message?.components || [], component => {
    const content = component?.content || component?.data?.content;
    if (content) chunks.push(String(content));
  });
  return chunks.join('\n');
}

module.exports = {
  DEFAULT_ACCENT,
  SERVER_EMOJI,
  panelTitle,
  panelFooter,
  normalizeAccentColor,
  buildV2Panel,
  walkComponents,
  componentCustomId,
  findComponentByCustomId,
  messageComponentText
};
