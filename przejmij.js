const {
  Events,
  PermissionsBitField,
  EmbedBuilder
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { buildV2Panel } = require("./componentsV2");

module.exports = (client) => {

  const REALIZATOR_ROLE_ID =
    "1531472719504478227";

  const CATEGORY_CLAIMED_ID =
    "1531472720192082070";

  const CATEGORY_UNCLAIMED_ID =
    "1531472720192082071";

  function cleanTicketName(name) {
    return String(name || "ticket")
      .toLowerCase()
      .replace(/[\s_]+/g, "-")
      .replace(/[^a-z0-9ąćęłńóśźż-]/gi, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 85) || "ticket";
  }

  function lockTicketName(currentName) {
    const clean = cleanTicketName(currentName).replace(/^unlock-/, "").replace(/^lock-/, "");
    return `lock-${clean}`;
  }

  function unlockTicketName(currentName) {
    const clean = cleanTicketName(currentName).replace(/^lock-/, "").replace(/^unlock-/, "");
    return `unlock-${clean}`;
  }

  const EMOJI = {

    warning:
      "<:warning:1531782439427375156>",

    zap:
      "<:PIORUN:1531782649520062515>",

    lock:
      "<:lock:1531782808354160861>"
  };

  // =====================================
  // CLAIMED
  // =====================================
  const claimedTickets =
    new Map();

  const BANNER_CLAIM_NAME = "flash-claim-banner-compact.jpg";
  const BANNER_CLAIM_FILE = path.join(__dirname, "assets", BANNER_CLAIM_NAME);
  const BANNER_CLAIM_AVAILABLE = fs.existsSync(BANNER_CLAIM_FILE);
  const BANNER_CLAIM_URL = BANNER_CLAIM_AVAILABLE
    ? `attachment://${BANNER_CLAIM_NAME}`
    : "https://i.imgur.com/hJcfVZ5.jpg";

  if (!BANNER_CLAIM_AVAILABLE) {
    console.warn(`BANNER ASSET MISSING: ${BANNER_CLAIM_FILE}. Using remote fallback.`);
  }

  function getClaimedUserId(channel) {
    const saved = claimedTickets.get(channel?.id);
    if (saved) return saved;

    const clientId = String(channel?.topic || "").split(":")[0];
    const overwrite = channel?.permissionOverwrites?.cache?.find(item =>
      item.type === 1 &&
      item.id !== clientId &&
      item.id !== client.user.id &&
      item.allow?.has?.(PermissionsBitField.Flags.ManageMessages)
    );

    return overwrite?.id || null;
  }

  function buildTicketActionPanel(title, description) {
    const payload = buildV2Panel({
      accentColor: 0xffd100,
      bannerUrl: BANNER_CLAIM_URL,
      bannerFirst: false,
      title: `${EMOJI.zap} ︲ **ғʟᴀѕʜ sʜᴏᴘ × ${title}**`,
      description,
      footer: "-# © 2026 Flash Shop"
    });
    if (BANNER_CLAIM_AVAILABLE) {
      payload.files = [{
        attachment: BANNER_CLAIM_FILE,
        name: BANNER_CLAIM_NAME
      }];
    }
    return payload;
  }

  // =====================================
  // INTERACTIONS
  // =====================================
  client.on(
    Events.InteractionCreate,
    async (interaction) => {

      if (
        !interaction.isChatInputCommand()
      ) return;

      // =====================================
      // CHECK TICKET
      // =====================================
      const validTicket =

        interaction.channel.name.startsWith("exchange-") ||

        interaction.channel.name.startsWith("unlock-") ||

        interaction.channel.name.startsWith("lock-") ||

        interaction.channel.name.startsWith("buy-") ||

        interaction.channel.name.startsWith("help-") ||

        interaction.channel.name.startsWith("middleman-") ||

        interaction.channel.name.startsWith("blik-") ||

        interaction.channel.name.startsWith("paypal-") ||

        interaction.channel.name.startsWith("crypto-") ||

        interaction.channel.name.startsWith("ltc-") ||

        interaction.channel.name.startsWith("psc-") ||

        interaction.channel.name.startsWith("skrill-");

      // =====================================
      // /PRZEJMIJ
      // =====================================
      if (
        interaction.commandName ===
        "przejmij"
      ) {

        try {

          // role check
          if (
            !interaction.member.roles.cache.has(
              REALIZATOR_ROLE_ID
            )
          ) {

            return interaction.reply({

              content:
                `${EMOJI.warning} Nie jesteś realizatorem.`,

              flags: 64
            });
          }

          // ticket check
          if (!validTicket) {

            return interaction.reply({

              content:
                `${EMOJI.warning} To nie jest ticket.`,

              flags: 64
            });
          }

          // already claimed disabled
          if (
            getClaimedUserId(interaction.channel)
          ) {

            return interaction.reply({

              content:
                `${EMOJI.warning} Ticket jest już przejęty.`,

              flags: 64
            });
          }

          // Potwierdzamy komendę przed wolniejszymi operacjami Discord API.
          await interaction.deferReply();

          // =====================================
          // HIDE ROLE
          // =====================================
          await interaction.channel.permissionOverwrites.edit(

            REALIZATOR_ROLE_ID,

            {
              ViewChannel: false
            }
          );

          // =====================================
          // ADD USER ACCESS
          // =====================================
          await interaction.channel.permissionOverwrites.edit(

            interaction.user.id,

            {

              ViewChannel: true,
              SendMessages: true,
              ReadMessageHistory: true,
              ManageMessages: true
            }
          );

          await interaction.channel.setParent(CATEGORY_CLAIMED_ID, { lockPermissions: false }).catch(() => {});
          await interaction.channel.setName(lockTicketName(interaction.channel.name)).catch(() => {});

          // save
          claimedTickets.set(

            interaction.channel.id,

            interaction.user.id
          );

          return interaction.editReply(
            buildTicketActionPanel(
              "ᴛɪᴄᴋᴇᴛ ᴘʀᴢᴇᴊęᴛʏ",
              `> ${EMOJI.zap} ︲ Ticket został przejęty przez: ${interaction.user}`
            )
          );

          // embed
          const embed =
            new EmbedBuilder()

              .setColor('#ffd100')

              .setDescription(
                `${EMOJI.zap} Ticket został przejęty przez ${interaction.user}`
              );

          return interaction.reply({

            embeds: [embed]
          });

        } catch (err) {

          console.log(
            "❌ /przejmij error:",
            err
          );
        }
      }

      // =====================================
      // /ODPRZYJMIJ
      // =====================================
      if (
        interaction.commandName ===
        "odprzyjmij"
      ) {

        try {

          // role check
          if (
            !interaction.member.roles.cache.has(
              REALIZATOR_ROLE_ID
            )
          ) {

            return interaction.reply({

              content:
                `${EMOJI.warning} Nie jesteś realizatorem.`,

              flags: 64
            });
          }

          // ticket check
          if (!validTicket) {

            return interaction.reply({

              content:
                `${EMOJI.warning} To nie jest ticket.`,

              flags: 64
            });
          }

          // not claimed
          const claimedUserId = getClaimedUserId(interaction.channel);
          if (!claimedUserId) {

            return interaction.reply({

              content:
                `${EMOJI.warning} Ticket nie jest przejęty.`,

              flags: 64
            });
          }

          // Potwierdzamy komendę przed wolniejszymi operacjami Discord API.
          await interaction.deferReply();

          // =====================================
          // RESTORE ROLE
          // =====================================
          await interaction.channel.permissionOverwrites.edit(

            REALIZATOR_ROLE_ID,

            {

              ViewChannel: true,
              SendMessages: true,
              ReadMessageHistory: true,
              ManageMessages: true
            }
          );

          // =====================================
          // REMOVE USER OVERWRITE
          // =====================================
          await interaction.channel.permissionOverwrites.delete(

            claimedUserId

          ).catch(() => {});

          await interaction.channel.setParent(CATEGORY_UNCLAIMED_ID, { lockPermissions: false }).catch(() => {});
          await interaction.channel.setName(unlockTicketName(interaction.channel.name)).catch(() => {});

          // remove claim
          claimedTickets.delete(
            interaction.channel.id
          );

          return interaction.editReply(
            buildTicketActionPanel(
              "ᴛɪᴄᴋᴇᴛ ᴏᴅᴘʀᴢᴇᴊęᴛʏ",
              `> ${EMOJI.lock} ︲ Ticket został oddany przez: ${interaction.user}`
            )
          );

          // embed
          const embed =
            new EmbedBuilder()

              .setColor('#ffd100')

              .setDescription(
                `${EMOJI.lock} Ticket został oddany przez ${interaction.user}`
              );

          return interaction.reply({

            embeds: [embed]
          });

        } catch (err) {

          console.log(
            "❌ /odprzyjmij error:",
            err
          );
        }
      }
    }
  );
};
