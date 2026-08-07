const {
  EmbedBuilder,
  Events,
  MessageFlags
} = require('discord.js');
const store = require('./dataStore');
const { EMOJI } = require('./emojis');
const { messageComponentText } = require('./componentsV2');

const LOG_CHANNEL_ID = '1531472720603254794';
const ROLE_5 = '1531472719504478221';
const ROLE_10 = '1531472719504478222';
const OWNER_ROLE_ID = process.env.OWNER_ROLE_ID || '1531472719504478227';

const INVITE_COMMANDS = new Set([
  'myinvite',
  'invites',
  'checkinvites',
  'topinvites',
  'testinvite'
]);

function collectMessageText(message) {
  const parts = [message?.content || '', messageComponentText(message)];

  for (const embed of message?.embeds || []) {
    parts.push(embed?.title || '', embed?.description || '');
    for (const field of embed?.fields || []) {
      parts.push(field?.name || '', field?.value || '');
    }
    parts.push(embed?.footer?.text || '');
  }

  return parts.filter(Boolean).join('\n');
}

function normalizeInviteLogText(text) {
  return String(text || '')
    .replace(/<a?:[A-Za-z0-9_]+:\d+>/g, ' ')
    .replace(/[\*_`~#|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseInviteLogMessage(message) {
  const text = normalizeInviteLogText(collectMessageText(message));
  if (!/(?:zaprosi(?:ł|l)|zaproszenie|invites?)/iu.test(text)) return null;

  const inviterMatch = text.match(
    /(?:zaprosi(?:ł|l)|inviter)\s*:?\s*<@!?(\d{17,20})>/iu
  );
  if (!inviterMatch) return null;

  const memberMatch = text.match(
    /(?:nowy\s+użytkownik|new\s+user)\s*:?\s*<@!?(\d{17,20})>/iu
  );
  const totalMatch = text.match(
    /(?:łącznie\s+zaproszeń|zaproszeń\s+łącznie|total\s+invites?)\s*:?\s*(\d+)/iu
  );
  const codeMatch = text.match(
    /(?:kod(?:\s+zaproszenia)?|invite\s+code)\s*:?\s*([A-Za-z0-9_-]{2,32})/iu
  );

  return {
    inviterId: inviterMatch[1],
    memberId: memberMatch?.[1] || null,
    total: totalMatch ? Number(totalMatch[1]) : null,
    inviteCode: codeMatch?.[1] || null
  };
}

module.exports = client => {
  if (client.__flashshopInvitesLoaded) return;
  client.__flashshopInvitesLoaded = true;

  const inviteCache = new Map();
  const personalInvites = new Map();
  const pendingInviteUses = new Map();
  const guildJoinQueues = new Map();

  async function updateRewardRoles(member, total) {
    if (!member || member.user?.bot) return;

    if (total >= 20) {
      await member.roles.add(ROLE_10).catch(() => {});
      await member.roles.remove(ROLE_5).catch(() => {});
      return;
    }

    if (total >= 10) {
      await member.roles.add(ROLE_5).catch(() => {});
      await member.roles.remove(ROLE_10).catch(() => {});
      return;
    }

    await member.roles.remove(ROLE_5).catch(() => {});
    await member.roles.remove(ROLE_10).catch(() => {});
  }

  function recordFromMessage(message) {
    const parsed = parseInviteLogMessage(message);
    const guildId = String(message?.guildId || message?.guild?.id || '');
    if (!parsed || !guildId || !message?.id) return null;

    return {
      guildId,
      messageId: String(message.id),
      inviterId: parsed.inviterId,
      memberId: parsed.memberId,
      total: parsed.total,
      inviteCode: parsed.inviteCode,
      joinedAt: message.createdAt?.toISOString?.() ||
        (message.createdTimestamp ? new Date(message.createdTimestamp).toISOString() : null)
    };
  }

  async function importInviteMessage(message) {
    if (!message || message.channelId !== LOG_CHANNEL_ID) return false;
    const record = recordFromMessage(message);
    if (!record) return false;

    const result = store.importInviteLog(record);
    if (!result.imported) return false;

    const guild = message.guild || client.guilds.cache.get(record.guildId);
    const member = await guild?.members?.fetch(record.inviterId).catch(() => null);
    await updateRewardRoles(member, result.total);
    console.log(`✅ Zaimportowano log zaproszenia ${message.id}; ${record.inviterId} ma ${result.total}.`);
    return true;
  }

  async function scanInviteHistory() {
    for (const guild of client.guilds.cache.values()) {
      const channel = await guild.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
      if (!channel?.isTextBased?.() || !channel.messages?.fetch) {
        console.log(`❌ Nie znaleziono kanału logów zaproszeń: ${LOG_CHANNEL_ID}`);
        continue;
      }

      const messages = [];
      let before;

      while (true) {
        const batch = await channel.messages.fetch({
          limit: 100,
          ...(before ? { before } : {})
        }).catch(error => {
          console.log('❌ Błąd pobierania historii zaproszeń:', error?.message || error);
          return null;
        });

        if (!batch?.size) break;
        messages.push(...batch.values());
        before = batch.last()?.id;
        if (batch.size < 100 || !before) break;
      }

      messages.sort((a, b) =>
        Number(a.createdTimestamp || 0) - Number(b.createdTimestamp || 0)
      );

      const records = messages.map(recordFromMessage).filter(Boolean);
      const result = store.importInviteLogs(records);

      if (result.imported > 0) {
        for (const affected of result.affected) {
          if (affected.guildId !== guild.id) continue;
          const member = await guild.members.fetch(affected.inviterId).catch(() => null);
          await updateRewardRoles(member, affected.total);
        }
      }

      console.log(
        `✅ Historia zaproszeń: sprawdzono ${messages.length}, rozpoznano ${records.length}, ` +
        `zaimportowano ${result.imported}, duplikaty/pominięte ${result.skipped}, konflikty ${result.conflicts}.`
      );
    }
  }

  function rememberInviteDeltas(guildId, oldInvites, newInvites) {
    const pending = pendingInviteUses.get(guildId) || new Map();

    for (const invite of newInvites.values()) {
      const oldUses = Number(oldInvites.get(invite.code) || 0);
      const newUses = Number(invite.uses || 0);
      const alreadyPending = Number(pending.get(invite.code)?.remaining || 0);
      const observedDelta = Math.max(0, newUses - oldUses);
      if (observedDelta <= 0) continue;

      pending.set(invite.code, {
        invite,
        remaining: alreadyPending + observedDelta
      });
    }

    pendingInviteUses.set(guildId, pending);
    return pending;
  }

  function takeUsedInvite(pending) {
    const candidate = [...pending.values()]
      .filter(entry => Number(entry.remaining || 0) > 0)
      .sort((a, b) => Number(b.remaining || 0) - Number(a.remaining || 0))[0];

    if (!candidate) return null;
    candidate.remaining -= 1;
    if (candidate.remaining <= 0) pending.delete(candidate.invite.code);
    return candidate.invite;
  }

  async function handleGuildMemberAdd(member) {
    if (!member || member.user?.bot) return;

    const guild = member.guild;
    const oldInvites = inviteCache.get(guild.id) || new Map();
    const newInvites = await guild.invites.fetch();
    const pending = rememberInviteDeltas(guild.id, oldInvites, newInvites);

    inviteCache.set(
      guild.id,
      new Map(newInvites.map(invite => [invite.code, Number(invite.uses || 0)]))
    );

    const usedInvite = takeUsedInvite(pending);
    if (!usedInvite) {
      console.log(`⚠️ INVITE JOIN: nie udało się ustalić zaproszenia dla ${member.id}.`);
      return;
    }

    const ownerId = String(
      personalInvites.get(usedInvite.code) ||
      store.getInviteCodeOwner(guild.id, usedInvite.code) ||
      usedInvite.inviter?.id ||
      ''
    );

    if (!ownerId || ownerId === member.id) return;

    const joinRecord = store.recordInviteJoin({
      guildId: guild.id,
      memberId: member.id,
      inviterId: ownerId,
      inviteCode: usedInvite.code,
      joinedAt: member.joinedAt?.toISOString?.() || new Date().toISOString()
    });

    if (!joinRecord.recorded) return;

    const inviterMember = await guild.members.fetch(ownerId).catch(() => null);
    await updateRewardRoles(inviterMember, joinRecord.total);

    const logChannel = await guild.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (!logChannel?.send) return;

    const embed = new EmbedBuilder()
      .setColor('#ffd100')
      .setTitle(`${EMOJI.notification} Flash Shop × NOWE ZAPROSZENIE`)
      .setDescription(
`${EMOJI.user} **Nowy użytkownik:** <@${member.id}>
${EMOJI.notification} **Zaprosił:** <@${ownerId}>
${EMOJI.people} **Łącznie zaproszeń:** **${joinRecord.total}**

${EMOJI.star} **Nagrody:**
> 10 osób = <@&${ROLE_5}> *(zniżka -5%)*
> 20 osób = <@&${ROLE_10}> *(zniżka -10%)*

${EMOJI.exclamation} Promocja działa wyłącznie na zakup kont i nie obejmuje exchange.
${EMOJI.arrow} **Kod zaproszenia:** \`${usedInvite.code}\``
      )
      .setFooter({
        text: 'Komendy: /invites • /myinvite • /topinvites • /checkinvites'
      })
      .setTimestamp();

    await logChannel.send({
      embeds: [embed],
      allowedMentions: { parse: [] }
    });
  }

  function enqueueGuildJoin(member) {
    const guildId = String(member?.guild?.id || '');
    if (!guildId) return;

    const previous = guildJoinQueues.get(guildId) || Promise.resolve();
    const current = previous
      .catch(() => {})
      .then(() => handleGuildMemberAdd(member))
      .catch(error => console.error('❌ Join Invite Error:', error?.stack || error))
      .finally(() => {
        if (guildJoinQueues.get(guildId) === current) guildJoinQueues.delete(guildId);
      });

    guildJoinQueues.set(guildId, current);
  }

  client.once(Events.ClientReady, async () => {
    try {
      for (const guild of client.guilds.cache.values()) {
        const invites = await guild.invites.fetch();
        inviteCache.set(
          guild.id,
          new Map(invites.map(invite => [invite.code, Number(invite.uses || 0)]))
        );
      }

      console.log('✅ Invite system loaded');
      await scanInviteHistory();
    } catch (error) {
      console.error('❌ Invite Ready Error:', error?.stack || error);
    }
  });

  client.on(Events.GuildMemberAdd, enqueueGuildJoin);

  client.on(Events.InviteCreate, invite => {
    const guildId = String(invite?.guild?.id || '');
    if (!guildId || !invite?.code) return;
    const cached = inviteCache.get(guildId) || new Map();
    cached.set(invite.code, Number(invite.uses || 0));
    inviteCache.set(guildId, cached);

    if (invite.inviter?.id) {
      personalInvites.set(invite.code, invite.inviter.id);
      store.setInviteCodeOwner(guildId, invite.code, invite.inviter.id);
    }
  });

  client.on(Events.InviteDelete, invite => {
    const guildId = String(invite?.guild?.id || '');
    inviteCache.get(guildId)?.delete(invite?.code);
    pendingInviteUses.get(guildId)?.delete(invite?.code);
  });

  client.on(Events.MessageCreate, message => {
    if (message.channelId !== LOG_CHANNEL_ID) return;
    importInviteMessage(message).catch(error =>
      console.error('❌ Invite Log Import Error:', error?.stack || error)
    );
  });

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand?.()) return;
    if (!INVITE_COMMANDS.has(interaction.commandName)) return;

    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      if (interaction.commandName === 'myinvite') {
        const invite = await interaction.channel.createInvite({
          maxAge: 0,
          maxUses: 0,
          unique: true
        });

        personalInvites.set(invite.code, interaction.user.id);
        store.setInviteCodeOwner(
          interaction.guild.id,
          invite.code,
          interaction.user.id
        );

        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffd100')
              .setTitle(`${EMOJI.arrow} Flash Shop × TWÓJ LINK`)
              .setDescription(
`${EMOJI.user} ${interaction.user}

${EMOJI.arrow} Twój link:
https://discord.gg/${invite.code}`
              )
          ]
        });
      }

      if (interaction.commandName === 'invites') {
        const amount = store.getInviteCount(interaction.guild.id, interaction.user.id);
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffd100')
              .setTitle(`${EMOJI.people} Flash Shop × INVITES`)
              .setDescription(
`${EMOJI.user} ${interaction.user}

Zaprosiłeś **${amount}** osób.

${EMOJI.exclamation} Promocja działa wyłącznie na zakup kont i nie obejmuje exchange.`
              )
          ]
        });
      }

      if (interaction.commandName === 'checkinvites') {
        const user = interaction.options.getUser('osoba');
        const amount = store.getInviteCount(interaction.guild.id, user.id);
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffd100')
              .setTitle(`${EMOJI.people} Flash Shop × CHECK INVITES`)
              .setDescription(`${EMOJI.user} ${user}\n\nPosiada **${amount}** zaproszeń.`)
          ]
        });
      }

      if (interaction.commandName === 'topinvites') {
        const leaders = store.getInviteLeaderboard(interaction.guild.id, 10);
        const description = leaders.length
          ? leaders.map((entry, index) =>
              `**${index + 1}.** <@${entry.userId}> — **${entry.invites} osób**`
            ).join('\n')
          : 'Brak danych.';

        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffd100')
              .setTitle(`${EMOJI.owner} Flash Shop × TOP INVITES`)
              .setDescription(description)
          ],
          allowedMentions: { parse: [] }
        });
      }

      if (interaction.commandName === 'testinvite') {
        if (!interaction.member.roles.cache.has(OWNER_ROLE_ID)) {
          return interaction.editReply({
            content: `${EMOJI.noAnimated} Nie masz permisji.`
          });
        }

        const user = interaction.options.getUser('osoba');
        const amount = interaction.options.getInteger('ilosc');
        const total = store.addInviteCount(interaction.guild.id, user.id, amount);
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        await updateRewardRoles(member, total);

        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffd100')
              .setTitle(`${EMOJI.settings} Flash Shop × TEST INVITE`)
              .setDescription(
`Dodano **${amount}** zaproszeń użytkownikowi ${user}.

${EMOJI.people} Aktualnie ma **${total}** zaproszeń.`
              )
          ]
        });
      }
    } catch (error) {
      console.error('❌ Invite Command Error:', error?.stack || error);
      const content = `${EMOJI.noAnimated} Nie udało się wykonać komendy zaproszeń.`;
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content, embeds: [] }).catch(() => {});
      }
      return interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  });
};

module.exports.parseInviteLogMessage = parseInviteLogMessage;
module.exports.normalizeInviteLogText = normalizeInviteLogText;
