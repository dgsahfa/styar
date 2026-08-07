const { Events, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { EMOJI } = require('./emojis');

module.exports = client => {
  if (client.__flashshopAutoLcLoaded) return;
  client.__flashshopAutoLcLoaded = true;

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'autolc') return;

    const hasPermission =
      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
      interaction.memberPermissions?.has(PermissionFlagsBits.ManageWebhooks);

    if (!hasPermission) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Potrzebujesz uprawnienia **Zarządzanie webhookami**.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const channel = interaction.channel;
    if (!channel?.isTextBased?.() || typeof channel.createWebhook !== 'function') {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Tej komendy można użyć tylko na kanale tekstowym serwera.`,
        flags: MessageFlags.Ephemeral
      });
    }

    const user = interaction.options.getUser('uzytkownik', true);
    const text = interaction.options.getString('tekst', true).trim();

    if (!text) {
      return interaction.reply({
        content: `${EMOJI.noAnimated} Treść legit checka nie może być pusta.`,
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const hooks = await channel.fetchWebhooks();
      let webhook = hooks.find(hook =>
        hook.owner?.id === client.user.id && hook.name === 'Flash Shop AutoLC'
      );

      if (!webhook) {
        webhook = await channel.createWebhook({
          name: 'Flash Shop AutoLC',
          reason: 'Flash Shop AutoLC'
        });
      }

      const member = await interaction.guild?.members.fetch(user.id).catch(() => null);
      const displayName = member?.displayName || user.globalName || user.username;

      await webhook.send({
        content: text,
        username: `${displayName} • AutoLC`.slice(0, 80),
        avatarURL: user.displayAvatarURL({ size: 256 }),
        allowedMentions: { parse: ['users', 'roles'] }
      });

      await interaction.editReply({ content: `${EMOJI.yesAnimated} Legit check został wysłany.` });
    } catch (error) {
      console.error('AUTOLC ERROR:', error);
      await interaction.editReply({
        content: `${EMOJI.noAnimated} Nie udało się wysłać AutoLC. Sprawdź uprawnienia bota do webhooków.`
      });
    }
  });
};
