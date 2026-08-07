// =====================================
// GIVEAWAY SYSTEM FINAL FIXED
// =====================================

const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    Events,
    PermissionFlagsBits
} = require("discord.js");

const fs = require("fs");
const path = require("path");
const { getBannerUrl } = require('./flashBranding');
const { buildV2Panel, panelTitle, panelFooter, SERVER_EMOJI } = require('./componentsV2');

module.exports = (client) => {

    // =====================================
    // CONFIG
    // =====================================

    // Opcjonalne ID kanału konkursów. Bez niego giveaway pojawi się na kanale użycia komendy.
    const GIVEAWAY_CHANNEL_ID = process.env.GIVEAWAY_CHANNEL_ID || null;
    const TICKET_PANEL_CHANNEL_ID = process.env.TICKET_PANEL_CHANNEL_ID || '1531472721064624172';

    const DATA_DIR = path.join(__dirname, "data");
    const DATA_FILE = path.join(DATA_DIR, "giveaways.json");
    const LEGACY_DATA_FILE = path.join(__dirname, "giveaways.json");

    // =====================================
    // EMOJI
    // =====================================

    const EMOJI = {

        ticket:
            "<:TICKET:1531782938461470880>",

        pin:
            "<:PIN:1531782665550958692>",

        zap:
            "<:PIORUN:1531782649520062515>",

        lock:
            "<:ZAMKNIETE:1531782808354160861>",

        warning:
            "<:PILNE:1531782439427375156>",

        admin:
            "<:ADM:1531782709163327600>",

        clock:
            "<:CZAS:1531782924167418096>",

        arrow:
            "<a:Arrow_White:1531783232914325656>",

        nitro:
            "<:boost:1531783014101684358>",

        confetti:
            "<:confetti:1531782993692070010>",

        green:
            "<a:yes:1531787118479802539>",

        red:
            "<a:no:1531787149177786379>",

        reroll:
            "<:strzalka:1531782511158362174>"
    };

    // =====================================
    // DATABASE
    // =====================================

    let giveaways = {};

    function saveData() {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const temporaryFile = `${DATA_FILE}.tmp`;
        fs.writeFileSync(temporaryFile, JSON.stringify(giveaways, null, 2), "utf8");
        fs.renameSync(temporaryFile, DATA_FILE);
    }

    function loadData() {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        if (!fs.existsSync(DATA_FILE) && fs.existsSync(LEGACY_DATA_FILE)) {
            fs.copyFileSync(LEGACY_DATA_FILE, DATA_FILE);
        }
        if (!fs.existsSync(DATA_FILE)) saveData();

        try {
            const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
            giveaways = parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed
                : {};
        } catch (error) {
            console.error("❌ Nie udało się odczytać giveaways.json, zachowuję uszkodzoną kopię:", error.message);
            fs.copyFileSync(DATA_FILE, `${DATA_FILE}.broken-${Date.now()}`);
            giveaways = {};
            saveData();
        }
    }

    loadData();

    // =====================================
    // READY
    // =====================================

    client.once(
        Events.ClientReady,
        async () => {

            console.log(
                "✅ Giveaway loaded"
            );

            startChecker();
        }
    );

    // =====================================
    // TIME PARSER
    // =====================================

    function parseTime(time) {
        const normalized = String(time || "").trim().toLowerCase();
        const value = parseInt(normalized, 10);
        if (!Number.isFinite(value) || value <= 0) return null;

        if (normalized.endsWith("m"))
            return value * 60000;

        if (normalized.endsWith("h"))
            return value * 3600000;

        if (normalized.endsWith("d"))
            return value * 86400000;

        return null;
    }

    function pickWinner(giveaway) {
        if (!giveaway?.entries?.length) return null;
        const users = [];
        const bonus = Math.max(0, Number(giveaway.bonus) || 0);
        for (const userId of giveaway.entries) {
            for (let entry = 0; entry <= bonus; entry += 1) users.push(userId);
        }
        return users[Math.floor(Math.random() * users.length)] || null;
    }

    function giveawayPayload(id, giveaway, options = {}) {
        const ended = Boolean(options.ended);
        const winners = Array.isArray(options.winners) ? options.winners : [];

        const description = ended
            ? [
                `${EMOJI.pin} **︲ Nagroda:** \`${giveaway.reward}\``,
                `${EMOJI.admin} **︲ Wygrali:** ${winners.length ? winners.map(userId => `<@${userId}>`).join(', ') : 'Brak'}`,
                `${EMOJI.ticket} **︲ Uczestnicy:** \`${giveaway.entries.length} osób\``,
                `${EMOJI.clock} **︲ Zakończono:** <t:${Math.floor(Date.now() / 1000)}:R>`
              ].join('\n')
            : [
                `${EMOJI.pin} **︲ Nagroda:** \`${giveaway.reward}\``,
                `${EMOJI.admin} **︲ Liczba zwycięzców:** \`${giveaway.winners}\``,
                `${EMOJI.clock} **︲ Koniec:** <t:${Math.floor(giveaway.endAt / 1000)}:R>`,
                `${EMOJI.ticket} **︲ Uczestnicy:** \`${giveaway.entries.length} osób\``
              ].join('\n');

        const actionRow = new ActionRowBuilder();

        if (ended) {
            actionRow.addComponents(
                new ButtonBuilder()
                    .setCustomId(`reroll_${id}`)
                    .setLabel('REROLL')
                    .setEmoji({ id: '1531782511158362174', name: 'strzalka' })
                    .setStyle(ButtonStyle.Secondary)
            );
        } else {
            actionRow.addComponents(
                new ButtonBuilder()
                    .setCustomId(`join_${id}`)
                    .setLabel('Kliknij, aby dołączyć do konkursu!')
                    .setEmoji({ id: '1531782993692070010', name: 'gwiazdka' })
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId(`contest_count_${id}`)
                    .setLabel(`${giveaway.entries.length} osób w konkursie`)
                    .setEmoji({ id: '1531782790209863710', name: 'ludzie' })
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(true)
            );
        }

        return buildV2Panel({
            accentColor: 0xffd100,
            bannerUrl: getBannerUrl('giveaway'),
            title: panelTitle(
                ended
                  ? 'ғʟᴀѕʜ sʜᴏᴘ × ᴋᴏɴᴋᴜʀѕ ᴢᴀᴋᴏɴ́ᴄᴢᴏɴʏ'
                  : 'ғʟᴀѕʜ sʜᴏᴘ × ᴋᴏɴᴋᴜʀѕ',
                SERVER_EMOJI.giveaway
            ),
            description,
            rows: [actionRow],
            footer: panelFooter(`© 2026 Flash Shop • Giveaway ID: ${id}`)
        });
    }

    function winnerAnnouncementPayload(id, giveaway, winners, options = {}) {
        const isReroll = Boolean(options.reroll);
        const winnerIds = Array.isArray(winners) ? winners.filter(Boolean) : [];
        const winnerMentions = winnerIds.map(winnerId => `<@${winnerId}>`).join(', ') || 'Brak';
        const reward = String(giveaway?.reward || 'Nie podano').replace(/`/g, 'ˋ').slice(0, 500);

        return {
            ...buildV2Panel({
                accentColor: 0xffd100,
                bannerUrl: getBannerUrl('giveaway'),
                title: panelTitle(
                    `ғʟᴀѕʜ sʜᴏᴘ × ${isReroll ? 'ɴᴏᴡʏ ᴢᴡʏᴄɪęᴢᴄᴀ' : 'ᴡʏɴɪᴋɪ ᴋᴏɴᴋᴜʀѕᴜ'}`,
                    SERVER_EMOJI.giveaway
                ),
                description: [
                    `### ${EMOJI.confetti} ︲ ${isReroll ? 'Nowy zwycięzca konkursu!' : 'Gratulacje, wygrałeś konkurs!'}`,
                    `> ${EMOJI.arrow} ︲ **Zwycięzca:** ${winnerMentions}`,
                    `> ${EMOJI.pin} ︲ **Nagroda:** \`${reward}\``,
                    `> ${EMOJI.ticket} ︲ **Odbiór nagrody:** zgłoś się na ticket.`,
                    `> -# ${EMOJI.arrow} ︲ Otwórz ticket na <#${TICKET_PANEL_CHANNEL_ID}> i podaj ID konkursu: \`${id}\`.`
                ].join('\n'),
                footer: panelFooter()
            }),
            allowedMentions: { users: winnerIds, parse: [] }
        };
    }

    // =====================================
    // UPDATE EMBED
    // =====================================

    async function updateGiveawayMessage(id) {

        const g =
            giveaways[id];

        if (!g) return;

        const channel =
            await client.channels.fetch(
                g.channelId
            ).catch(() => null);

        if (!channel) return;

        const msg =
            await channel.messages.fetch(
                g.messageId
            ).catch(() => null);

        if (!msg) return;

        const payload = giveawayPayload(id, g);

        try {
            await msg.edit(payload);
        } catch (error) {
            console.warn(`⚠️ Nie udało się przerobić starego giveaway ${id} na Components V2, wysyłam nowy panel:`, error?.message || error);
            const replacementMessage = await channel.send(payload);
            g.messageId = replacementMessage.id;
            saveData();
            await msg.delete().catch(() => {});
        }
    }

    // =====================================
    // AUTO END
    // =====================================

    function startChecker() {

        setInterval(async () => {

            for (const id in giveaways) {

                const g =
                    giveaways[id];

                if (g.ended)
                    continue;

                if (
                    Date.now() >=
                    g.endAt
                ) {

                    await endGiveaway(id);
                }
            }

        }, 5000);
    }

    // =====================================
    // END GIVEAWAY
    // =====================================

    async function endGiveaway(id) {

        const g =
            giveaways[id];

        if (!g) return;

        g.ended = true;

        saveData();

        const channel =
            await client.channels.fetch(
                g.channelId
            ).catch(() => null);

        if (!channel) return;

        const msg =
            await channel.messages.fetch(
                g.messageId
            ).catch(() => null);

        if (!msg) return;

        let users = [];

        for (const userId of g.entries) {

            users.push(userId);

            for (
                let i = 0;
                i < g.bonus;
                i++
            ) {

                users.push(userId);
            }
        }

        if (!users.length) {

            return channel.send({

                content:
                    `${EMOJI.red} Brak uczestników`
            });
        }

        const winners = [];

        while (
            winners.length <
            g.winners &&
            users.length > 0
        ) {

            const random =
                users[
                    Math.floor(
                        Math.random() *
                        users.length
                    )
                ];

            if (
                !winners.includes(
                    random
                )
            ) {

                winners.push(random);
            }

            users =
                users.filter(
                    x => x !== random
                );
        }

        const payload = giveawayPayload(id, g, { ended: true, winners });

        try {
            await msg.edit(payload);
        } catch (error) {
            const replacementMessage = await channel.send(payload);
            g.messageId = replacementMessage.id;
            saveData();
            await msg.delete().catch(() => {});
        }

        await channel.send(winnerAnnouncementPayload(id, g, winners));
    }

    // =====================================
    // INTERACTIONS
    // =====================================

    client.on(
        Events.InteractionCreate,
        async interaction => {

            // =====================================
            // CREATE GIVEAWAY
            // =====================================

            if (
                interaction.isChatInputCommand() &&
                interaction.commandName ===
                    "giveaway"
            ) {

                const reward =
                    interaction.options.getString(
                        "nagroda"
                    );

                const time =
                    interaction.options.getString(
                        "czas"
                    );

                const winners =
                    interaction.options.getInteger(
                        "winnerzy"
                    );

                const role =
                    interaction.options.getRole(
                        "rola"
                    );

                const bonus =
                    interaction.options.getInteger(
                        "bonus"
                    ) || 0;

                const ms =
                    parseTime(time);

                if (!ms) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Zły format czasu`,

                        flags: 64
                    });
                }

                const id =
                    Date.now().toString();

                const endAt =
                    Date.now() + ms;

                const channel = GIVEAWAY_CHANNEL_ID
                    ? await client.channels.fetch(GIVEAWAY_CHANNEL_ID)
                    : interaction.channel;

                if (!channel?.isTextBased?.()) {
                    return interaction.reply({
                        content: `${EMOJI.red} Nie znaleziono kanału do giveaway.`,
                        flags: 64
                    });
                }

                const giveawayData = {
                    reward,
                    winners,
                    roleId: role ? role.id : null,
                    bonus,
                    entries: [],
                    messageId: null,
                    channelId: channel.id,
                    endAt,
                    ended: false
                };

                const msg = await channel.send(giveawayPayload(id, giveawayData));
                giveawayData.messageId = msg.id;
                giveaways[id] = giveawayData;
                saveData();

                return interaction.reply({

                    content:
                        `${EMOJI.green} Giveaway utworzony`,

                    flags: 64
                });
            }

            // =====================================
            // JOIN BUTTON
            // =====================================

            if (
                interaction.isButton() &&
                interaction.customId.startsWith(
                    "join_"
                )
            ) {

                const id =
                    interaction.customId.split("_")[1];

                const g =
                    giveaways[id];

                if (!g) return;

                if (g.ended) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Giveaway zakończony`,

                        flags: 64
                    });
                }

                if (
                    g.roleId &&
                    !interaction.member.roles.cache.has(
                        g.roleId
                    )
                ) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Nie posiadasz wymaganej roli`,

                        flags: 64
                    });
                }

                if (
                    g.entries.includes(
                        interaction.user.id
                    )
                ) {

                    return interaction.reply({

                        content:
                            `${EMOJI.warning} Już bierzesz udział`,

                        flags: 64
                    });
                }

                g.entries.push(
                    interaction.user.id
                );

                saveData();

                await updateGiveawayMessage(id);

                return interaction.reply({

                    content:
                        `${EMOJI.green} Dołączono do giveaway`,

                    flags: 64
                });
            }


            // =====================================
            // UCZESTNICY GIVEAWAY
            // =====================================

            if (
                interaction.isChatInputCommand() &&
                interaction.commandName ===
                    "uczestnicy"
            ) {

                if (
                    !interaction.member.permissions.has(
                        PermissionFlagsBits.Administrator
                    )
                ) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Brak permisji`,

                        flags: 64
                    });
                }

                const id =
                    interaction.options.getString(
                        "id"
                    );

                const g =
                    giveaways[id];

                if (!g) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Nie znaleziono giveaway o ID: \`${id}\``,

                        flags: 64
                    });
                }

                const uniqueEntries =
                    [...new Set(g.entries)];

                const list =
                    uniqueEntries.length
                        ? uniqueEntries.map((userId, index) => `${index + 1}. <@${userId}> \`${userId}\``).join("\\n")
                        : "Brak uczestników";

                const chunks = [];
                let current = "";

                for (const line of list.split("\\n")) {
                    if ((current + "\\n" + line).length > 3500) {
                        chunks.push(current);
                        current = line;
                    } else {
                        current += current ? "\\n" + line : line;
                    }
                }

                if (current) chunks.push(current);

                const embed =
                    new EmbedBuilder()
                        .setColor("#ffd100")
                        .setTitle(`${EMOJI.ticket} UCZESTNICY GIVEAWAY`)
                        .setDescription(
`${EMOJI.pin} **Nagroda**
> ${g.reward}

${EMOJI.ticket} **ID**
> \`${id}\`

${EMOJI.zap} **Liczba uczestników**
> ${uniqueEntries.length}

${EMOJI.arrow} **Lista**
${chunks[0] || "Brak uczestników"}`
                        )
                        .setFooter({
                            text:
                                "© 2026 Flash Shop x Giveaway"
                        });

                await interaction.reply({
                    embeds: [embed],
                    flags: 64
                });

                for (let i = 1; i < chunks.length; i++) {
                    await interaction.followUp({
                        content: chunks[i],
                        flags: 64
                    });
                }

                return;
            }

            // =====================================
            // REROLL BUTTON
            // =====================================

            if (
                interaction.isChatInputCommand() &&
                interaction.commandName === "reroll"
            ) {
                if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
                    return interaction.reply({
                        content: `${EMOJI.red} Brak permisji`,
                        flags: 64
                    });
                }

                const id = interaction.options.getString("id");
                const giveaway = giveaways[id];
                if (!giveaway) {
                    return interaction.reply({
                        content: `${EMOJI.red} Nie znaleziono giveaway o ID: \`${id}\``,
                        flags: 64
                    });
                }

                const winner = pickWinner(giveaway);
                if (!winner) {
                    return interaction.reply({
                        content: `${EMOJI.red} Brak uczestników`,
                        flags: 64
                    });
                }

                return interaction.reply(
                    winnerAnnouncementPayload(id, giveaway, [winner], { reroll: true })
                );
            }

            if (
                interaction.isButton() &&
                interaction.customId.startsWith(
                    "reroll_"
                )
            ) {

                if (
                    !interaction.member.permissions.has(
                        PermissionFlagsBits.Administrator
                    )
                ) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Brak permisji`,

                        flags: 64
                    });
                }

                const id =
                    interaction.customId.split("_")[1];

                const g =
                    giveaways[id];

                if (!g) return;

                const winner = pickWinner(g);

                if (!winner) {

                    return interaction.reply({

                        content:
                            `${EMOJI.red} Brak uczestników`,

                        flags: 64
                    });
                }

                return interaction.reply(
                    winnerAnnouncementPayload(id, g, [winner], { reroll: true })
                );
            }
        }
    );
};
