const {
    Events,
    EmbedBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    MessageFlags
} = require("discord.js");

module.exports = (client) => {

    if (client.__flashshopLcLoaded) return;
    client.__flashshopLcLoaded = true;

    // =====================================
    // CONFIG
    // =====================================
    const STAFF_ROLE_ID = "1531472719504478227";
    const CLIENT_ROLE_ID = "1531472719504478225";
    const REP_CHANNEL_ID = "1531472720603254803";

    // =====================================
    // EMOJI
    // =====================================
    const EMOJI = {

        ticket: "<:TICKET:1531782938461470880>",
        pin: "<:PIN:1531782665550958692>",
        zap: "<:PIORUN:1531782649520062515>",
        lock: "<:ZAMKNIETE:1531782808354160861>",
        warning: "<:PILNE:1531782439427375156>",
        support: "<:WSPARCIE:1531782938461470880>",
        admin: "<:ADM:1531782709163327600>",
        list: "<:LIST:1531782725114265641>",
        clock: "<:CZAS:1531782924167418096>",

        money: "<a:m_:1531783276513988658>",
        arrow: "<a:Arrow_White:1531783232914325656>",
        nitro: "<:boost:1531783014101684358>",

        blik: "<:blik:1531787093829877860>",
        paypal: "<:paypal:1531787060002816170>",
        crypto: "<:crypto:1532135351177711846>",
        ltc: "<:ltc:1531787035701149859>",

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

        nordvpn: "<:NORDVPN:1531782955838734406>",
        mullvad: "<:mullvad:1531782808354160861>",
        tunnelbear: "<:TUNNELBEARVPN:1531782649520062515>",

        middleman: "<:LUDZIE:1531782790209863710>",
        cart: "<:SKLEP:1531782908774449323>",
        box: "<:SKLEP:1531782908774449323>",

        prime: "<:primevideo:1531782993692070010>"
    };

    client.on(Events.InteractionCreate, async (interaction) => {

        try {

            // =====================================
            // /LC COMMAND
            // =====================================
            if (
                interaction.isChatInputCommand() &&
                interaction.commandName === "lc"
            ) {

                if (!interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
                    return interaction.reply({
                        content: `${EMOJI.warning} Nie masz permisji.`,
                        flags: 64
                    });
                }

                const menu =
                    new StringSelectMenuBuilder()
                        .setCustomId("lc_type")
                        .setPlaceholder("Wybierz typ legit check")
                        .addOptions(
                            new StringSelectMenuOptionBuilder()
                                .setLabel("Purchased")
                                .setDescription("Zakup produktu")
                                .setValue("purchased"),

                            new StringSelectMenuOptionBuilder()
                                .setLabel("Exchange")
                                .setDescription("Wymiana metod")
                                .setValue("exchange"),

                            new StringSelectMenuOptionBuilder()
                                .setLabel("Konkurs")
                                .setDescription("Legit konkurs")
                                .setValue("contest")
                        );

                const row = new ActionRowBuilder().addComponents(menu);

                return interaction.reply({
                    content: `${EMOJI.money} Wybierz typ legit check`,
                    components: [row],
                    flags: 64
                });
            }

            // =====================================
            // SELECT MENU
            // =====================================
            if (
                interaction.isStringSelectMenu() &&
                interaction.customId === "lc_type"
            ) {

                const type = interaction.values[0];

                if (type === "purchased") {

                    const modal =
                        new ModalBuilder()
                            .setCustomId("lc_purchased")
                            .setTitle("Flash Shop • Purchased");

                    const product =
                        new TextInputBuilder()
                            .setCustomId("product")
                            .setLabel("Produkt")
                            .setPlaceholder("Netflix Premium")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    const price =
                        new TextInputBuilder()
                            .setCustomId("price")
                            .setLabel("Kwota")
                            .setPlaceholder("20")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    const payment =
                        new TextInputBuilder()
                            .setCustomId("payment")
                            .setLabel("Metoda płatności")
                            .setPlaceholder("BLIK")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(product),
                        new ActionRowBuilder().addComponents(price),
                        new ActionRowBuilder().addComponents(payment)
                    );

                    return interaction.showModal(modal);
                }

                if (type === "exchange") {

                    const modal =
                        new ModalBuilder()
                            .setCustomId("lc_exchange")
                            .setTitle("Flash Shop • Exchange");

                    const from =
                        new TextInputBuilder()
                            .setCustomId("from")
                            .setLabel("Z czego")
                            .setPlaceholder("LTC")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    const to =
                        new TextInputBuilder()
                            .setCustomId("to")
                            .setLabel("Na co")
                            .setPlaceholder("BLIK")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    const amount =
                        new TextInputBuilder()
                            .setCustomId("amount")
                            .setLabel("Kwota")
                            .setPlaceholder("300")
                            .setStyle(TextInputStyle.Short)
                            .setRequired(true);

                    modal.addComponents(
                        new ActionRowBuilder().addComponents(from),
                        new ActionRowBuilder().addComponents(to),
                        new ActionRowBuilder().addComponents(amount)
                    );

                    return interaction.showModal(modal);
                }

                if (type === "contest") {

                    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

                    const finalText =
                        `+rep ${interaction.user} konkurs`;

                    const embed =
                        new EmbedBuilder()
                            .setColor("#ffd100")
                            .setTitle(`${EMOJI.money} Flash Shop » Legit Check`)
                            .setDescription(
`${EMOJI.pin} **Legit utworzony**

${EMOJI.zap} \`\`\`
${finalText}
\`\`\`

${EMOJI.arrow} **Skopiuj wiadomość**
${EMOJI.arrow} **Wklej na <#${REP_CHANNEL_ID}>**`
                            )
                            .setFooter({ text: "© 2026 Flash Shop" })
                            .setTimestamp();

                    await interaction.channel.send({ embeds: [embed] });

                    return interaction.editReply({
                        content: `${EMOJI.money} Legit został wysłany.`
                    });
                }
            }

            // =====================================
            // PURCHASED
            // =====================================
            if (interaction.isModalSubmit() && interaction.customId === "lc_purchased") {

                await interaction.deferReply({ flags: MessageFlags.Ephemeral });

                const product = interaction.fields.getTextInputValue("product");
                const price = interaction.fields.getTextInputValue("price");
                const payment = interaction.fields.getTextInputValue("payment");

                const finalText =
                    `+rep ${interaction.user} Purchased ${product} ${price}PLN [${payment}]`;

                const embed =
                    new EmbedBuilder()
                        .setColor("#ffd100")
                        .setTitle(`${EMOJI.money} Flash Shop » Legit Check`)
                        .setDescription(
`${EMOJI.pin} **Legit utworzony**

${EMOJI.zap} \`\`\`
${finalText}
\`\`\`

${EMOJI.arrow} **Skopiuj wiadomość**
${EMOJI.arrow} **Wklej na <#${REP_CHANNEL_ID}>**`
                        )
                        .setFooter({ text: "© 2026 Flash Shop" })
                        .setTimestamp();

                await interaction.channel.send({ embeds: [embed] });

                return interaction.editReply({
                    content: `${EMOJI.money} Legit został wysłany.`
                });
            }

            // =====================================
            // EXCHANGE
            // =====================================
            if (interaction.isModalSubmit() && interaction.customId === "lc_exchange") {

                await interaction.deferReply({ flags: MessageFlags.Ephemeral });

                const from = interaction.fields.getTextInputValue("from");
                const to = interaction.fields.getTextInputValue("to");
                const amount = interaction.fields.getTextInputValue("amount");

                const finalText =
                    `+rep ${interaction.user} Exchange ${from} to ${to} ${amount}PLN`;

                const embed =
                    new EmbedBuilder()
                        .setColor("#ffd100")
                        .setTitle(`${EMOJI.money} Flash Shop » Legit Check`)
                        .setDescription(
`${EMOJI.pin} **Legit utworzony**

${EMOJI.zap} \`\`\`
${finalText}
\`\`\`

${EMOJI.arrow} **Skopiuj wiadomość**
${EMOJI.arrow} **Wklej na <#${REP_CHANNEL_ID}>**`
                        )
                        .setFooter({ text: "© 2026 Flash Shop" })
                        .setTimestamp();

                await interaction.channel.send({ embeds: [embed] });

                return interaction.editReply({
                    content: `${EMOJI.money} Legit został wysłany.`
                });
            }

        } catch (err) {
            console.log("❌ LC ERROR:", err);
            const payload = {
                content: `${EMOJI.warning} Nie udało się przygotować legit checka. Spróbuj ponownie.`,
                components: []
            };

            if (interaction.deferred || interaction.replied) {
                await interaction.editReply(payload).catch(() => {});
            } else if (interaction.isRepliable?.()) {
                await interaction.reply({
                    ...payload,
                    flags: MessageFlags.Ephemeral
                }).catch(() => {});
            }
        }
    });

    // =====================================
    // REMOVE ACCESS AFTER REP MESSAGE
    // =====================================
    client.on(Events.MessageCreate, async (message) => {

        try {

            if (message.author.bot || message.webhookId) return;
            if (message.channel.id !== REP_CHANNEL_ID) return;
            if (!/^\+rep(?:\s|$)/i.test(String(message.content || "").trim())) return;

            const guild = message.guild;
            // Autorem +rep jest klient. Dopiero teraz nadajemy rolę Klient,
            // zapisujemy transakcję w Panelu Klienta i zamykamy mu dostęp do ticketa.
            const clientId = message.author.id;
            const member = message.member || await guild.members.fetch(clientId).catch(() => null);

            if (member && !member.roles.cache.has(CLIENT_ROLE_ID)) {
                await member.roles.add(CLIENT_ROLE_ID, "Klient wystawił legit check +rep").catch(err => {
                    console.log("CLIENT ROLE ERROR:", err?.message || err);
                });
            }

            const ticket = guild.channels.cache.find(c =>
                c.topic?.startsWith(`${clientId}:`)
            );

            if (!ticket) return;

            await ticket.permissionOverwrites.edit(clientId, {
                ViewChannel: false,
                SendMessages: false,
                ReadMessageHistory: false
            });

            // Realizator ma dalej dostęp do ticketa, bo jego osobny overwrite zostaje bez zmian.
            await ticket.send({
                content: `${EMOJI.lock} Dostęp klienta do ticketa został usunięty po wysłaniu legit checka.`
            });

        } catch (err) {
            console.log("AUTO REMOVE ERROR:", err);
        }
    });
};
