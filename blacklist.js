const { Events, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { EMOJI } = require('./emojis');
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter, SERVER_EMOJI } = require('./componentsV2');

const REALIZATOR_ROLE_ID = '1531472719504478227';
const BLACKLIST_ROLE_ID = '1531813456557244667';
const BLACKLIST_LOG_CHANNEL_ID = '1531472720192082077';

function memberHasRole(member, roleId) {
  if (member?.roles?.cache?.has(roleId)) return true;
  return Array.isArray(member?.roles) && member.roles.includes(roleId);
}

function normalizeReason(value) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/`/g, 'ˋ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 1000);
}

function blacklistPayload(target, moderator, reason, action = 'add') {
  const removing = action === 'remove';

  return buildV2Panel({
    accentColor: 0xffd100,
    bannerUrl: getBannerUrl('tickets'),
    title: panelTitle('ғʟᴀѕʜ sʜᴏᴘ × ʙʟᴀᴄᴋʟɪѕᴛᴀ', SERVER_EMOJI.rules),
    description: [
      `### ${removing ? EMOJI.yesAnimated : EMOJI.noAnimated} ︲ Użytkownik ${removing ? 'usunięty z' : 'dodany do'} blacklisty`,
      `> ${EMOJI.people} ︲ **Użytkownik:** <@${target.id}>`,
      `> ${EMOJI.question} ︲ **Powód:** ${reason}`,
      `> ${EMOJI.staff} ︲ **Moderator:** <@${moderator.id}>`,
      `> -# ${EMOJI.arrowRightAnimated} ︲ ${removing ? 'Użytkownik może ponownie tworzyć tickety.' : 'Użytkownik nie może tworzyć nowych ticketów.'}`
    ].join('\n'),
    footer: panelFooter()
  });
}

module.exports = client => {
  if (client.__flashshopBlacklistLoaded) return;
  client.__flashshopBlacklistLoaded = true;

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;

    const removing = interaction.commandName === 'usunblacklista';
    if (!removing && interaction.commandName !== 'blacklista') return;

    const canManageBlacklist =
      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
      memberHasRole(interaction.member, REALIZATOR_ROLE_ID);

    if (!canManageBlacklist) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Tę komendę może użyć wyłącznie administrator lub Realizator.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (!interaction.guild) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Tej komendy można użyć tylko na serwerze.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const target = interaction.options.getUser('uzytkownik', true);
    const reason = normalizeReason(interaction.options.getString('powod', !removing))
      || (removing ? 'Nie podano powodu usunięcia.' : '');

    if (!reason) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Podaj krótki powód dodania do blacklisty.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (target.id === interaction.user.id) {
      return interaction.reply({
        content: removing
          ? `${EMOJI.noAnimated} Nie możesz usunąć samego siebie z Blacklisty.`
          : `${EMOJI.noAnimated} Nie możesz dodać samego siebie do Blacklisty.`,
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const [targetMember, blacklistRole] = await Promise.all([
        interaction.guild.members.fetch(target.id).catch(() => null),
        interaction.guild.roles.fetch(BLACKLIST_ROLE_ID).catch(() => null)
      ]);

      if (!targetMember) {
        return interaction.editReply({
          content: `${EMOJI.noAnimated} Nie znaleziono tego użytkownika na serwerze.`
        });
      }

      if (!blacklistRole) {
        return interaction.editReply({
          content: `${EMOJI.noAnimated} Nie znaleziono roli Blacklista (${BLACKLIST_ROLE_ID}).`
        });
      }

      if (!blacklistRole.editable || !targetMember.manageable) {
        return interaction.editReply({
          content: `${EMOJI.noAnimated} Bot nie może ${removing ? 'usunąć' : 'nadać'} tej roli. Sprawdź uprawnienie **Zarządzanie rolami** oraz kolejność ról.`
        });
      }

      if (!removing && targetMember.roles.cache.has(BLACKLIST_ROLE_ID)) {
        return interaction.editReply({
          content: `${EMOJI.warning} Ten użytkownik jest już na Blackliście.`
        });
      }

      if (removing && !targetMember.roles.cache.has(BLACKLIST_ROLE_ID)) {
        return interaction.editReply({
          content: `${EMOJI.warning} Ten użytkownik nie jest na Blackliście.`
        });
      }

      const auditReason = `${removing ? 'Usunięcie z Blacklisty' : 'Blacklista'} przez ${interaction.user.tag}: ${reason}`.slice(0, 500);
      if (removing) {
        await targetMember.roles.remove(blacklistRole, auditReason);
      } else {
        await targetMember.roles.add(blacklistRole, auditReason);
      }

      const logChannel = await client.channels.fetch(BLACKLIST_LOG_CHANNEL_ID).catch(() => null);
      if (!logChannel?.isTextBased?.() || typeof logChannel.send !== 'function') {
        return interaction.editReply({
          content: `${EMOJI.yesAnimated} ${removing ? 'Usunięto' : 'Dodano'} <@${target.id}> ${removing ? 'z' : 'do'} Blacklisty, ale kanał logów nie jest dostępny.`
        });
      }

      await logChannel.send({
        ...blacklistPayload(target, interaction.user, reason, removing ? 'remove' : 'add'),
        allowedMentions: { parse: [] }
      });

      return interaction.editReply({
        content: removing
          ? `${EMOJI.yesAnimated} Usunięto <@${target.id}> z Blacklisty. Użytkownik może ponownie tworzyć tickety.`
          : `${EMOJI.yesAnimated} Dodano <@${target.id}> do Blacklisty i zablokowano tworzenie ticketów.`
      });
    } catch (error) {
      console.error('BLACKLIST ERROR:', error);
      return interaction.editReply({
        content: removing
          ? `${EMOJI.noAnimated} Nie udało się usunąć użytkownika z Blacklisty. Sprawdź uprawnienia bota i kolejność ról.`
          : `${EMOJI.noAnimated} Nie udało się dodać użytkownika do Blacklisty. Sprawdź uprawnienia bota i kolejność ról.`
      }).catch(() => {});
    }
  });
};
