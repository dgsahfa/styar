const {
    Events,
    SlashCommandBuilder,
    PermissionFlagsBits
} = require("discord.js");

module.exports = (client) => {

    const GIVEAWAY_CHANNEL_ID = process.env.GIVEAWAY_CHANNEL_ID || null;

    const EMOJI = {
        gift: "<:gift:1531782993692070010>",
        green: "<a:green:1531787118479802539>",
        red: "<a:red:1531787149177786379>"
    };

    // MUST BE SHARED WITH GIVEAWAY.JS
    const giveaways = global.giveaways || new Map();
    global.giveaways = giveaways;

    // =========================
    // REGISTER COMMAND
    // =========================
    client.once(Events.ClientReady, async () => {

        const commands = [
            new SlashCommandBuilder()
                .setName("reroll")
                .setDescription("Reroll giveaway")
                .addStringOption(o =>
                    o.setName("giveaway_id")
                        .setDescription("ID giveaway")
                        .setRequired(true)
                )
                .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        ].map(c => c.toJSON());

        await client.application.commands.set(commands);

        console.log("✅ Reroll loaded");
    });

    // =========================
    // COMMAND LOGIC
    // =========================
    client.on(Events.InteractionCreate, async (interaction) => {

        if (!interaction.isChatInputCommand()) return;
        if (interaction.commandName !== "reroll") return;

        try {

            const id = interaction.options.getString("giveaway_id");

            if (!id) {
                return interaction.reply({
                    content: `${EMOJI.red} Brak ID giveaway`,
                    flags: 64
                });
            }

            const g = giveaways.get(id);

            if (!g) {
                return interaction.reply({
                    content: `${EMOJI.red} Nie znaleziono giveaway`,
                    flags: 64
                });
            }

            const users = g.users ? [...g.users] : [];

            if (!users.length) {
                return interaction.reply({
                    content: `${EMOJI.red} Brak uczestników`,
                    flags: 64
                });
            }

            const winner = users[Math.floor(Math.random() * users.length)];

            const channel = GIVEAWAY_CHANNEL_ID
                ? await client.channels.fetch(GIVEAWAY_CHANNEL_ID).catch(() => null)
                : interaction.channel;

            if (channel) {
                await channel.send(
                    `${EMOJI.gift} Nowy winner (reroll): <@${winner}>`
                );
            }

            return interaction.reply({
                content: `${EMOJI.green} Reroll wykonany!\n${EMOJI.gift} Winner: <@${winner}>`,
                flags: 64
            });

        } catch (err) {
            console.log("REROLL ERROR:", err);

            return interaction.reply({
                content: `${EMOJI.red} Błąd rerolla`,
                flags: 64
            });
        }
    });
};
