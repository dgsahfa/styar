const fs = require("fs");
const path = require("path");
const { EMOJI } = require("./emojis");

const BUILD_ID = 'flash-shop-v44-rep-recovery-2026-08-06';

// Testy są potrzebne podczas tworzenia bota, ale nie na hostingu. Starsze
// wdrożenia mogły zostawić je na dysku, więc usuwamy je przed startem.
function removeProductionTestFiles() {
  const testDirectory = path.join(__dirname, "tests");

  try {
    fs.rmSync(testDirectory, { recursive: true, force: true });

    for (const entry of fs.readdirSync(__dirname, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".test.js")) {
        fs.rmSync(path.join(__dirname, entry.name), { force: true });
      }
    }
  } catch (error) {
    console.warn("⚠️ Nie udało się posprzątać plików testowych:", error?.message || error);
  }
}

removeProductionTestFiles();

// Wispbyte może działać na starszym Node.js, który nie obsługuje --env-file.
// Dlatego bot sam wczytuje plik .env przed odczytaniem tokena.
function loadEnvFile(filePath = path.join(__dirname, ".env")) {
  if (!fs.existsSync(filePath)) return;

  try {
    const content = fs.readFileSync(filePath, "utf8");

    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;

      const separator = line.indexOf("=");
      if (separator <= 0) continue;

      const key = line.slice(0, separator).trim();
      let value = line.slice(separator + 1).trim();

      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  } catch (error) {
    console.warn("⚠️ Nie udało się wczytać pliku .env:", error?.message || error);
  }
}

loadEnvFile();

const {
  Client,
  GatewayIntentBits,
  Events,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionFlagsBits,
  Partials
} = require("discord.js");

// =====================================
// CONFIG
// =====================================

const TOKEN = process.env.TOKEN || process.env.BOT_TOKEN || process.env.DISCORD_TOKEN;

// Opcjonalnie możesz ustawić CLIENT_ID i GUILD_ID w zmiennych środowiskowych.
// Gdy ich nie podasz, bot sam użyje własnego ID i pierwszego serwera, na którym jest.
const CLIENT_ID = process.env.CLIENT_ID || null;
const GUILD_ID = process.env.GUILD_ID || null;

// Domyślnie komendy właścicielskie mogą wykonywać osoby z rolą Realizator.
const OWNER_ROLE_ID = process.env.OWNER_ROLE_ID || "1531472719504478227";

// =====================================
// CLIENT
// =====================================

const client = new Client({

  intents: [

    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],

  // Dzięki partials bot dostaje także zdarzenia usunięcia wiadomości,
  // których nie miał wcześniej w pamięci podręcznej.
  partials: [Partials.Message, Partials.Channel]
});


// Bot ma wiele niezależnych modułów Discord. Zwiększamy limit ostrzeżeń,
// ale każdy moduł nadal jest ładowany tylko raz.
client.setMaxListeners(30);
console.log(`🚀 Uruchamianie Flash Shop Bot... build=${BUILD_ID}`);

if (!TOKEN) {

  console.log("❌ Brak tokena!");

  process.exit(1);
}

// =====================================
// MODULES
// =====================================

const modules = [

  // Panel Klienta musi zarejestrować obsługę interakcji jako pierwszy.
  // Dzięki temu menu oraz /panelklienta są potwierdzane natychmiast.
  "./customerPanel",
  "./tickets",
  "./blacklist",
  "./welcome",
  "./autoLcModule",
  "./legit",
  "./opinie",
  "./kalkulator",
  "./obliczprowizje",
  "./cennik",
  "./onHand",
  "./regulamin",
  "./verify",
  "./propozycje",
  "./invites",
  "./lc",
  "./giveaway",
  "./przejmij"
];

for (const mod of modules) {
  try {
    const loadedModule = require(mod);
    const initialize =
      typeof loadedModule === "function"
        ? loadedModule
        : typeof loadedModule?.default === "function"
          ? loadedModule.default
          : typeof loadedModule?.setup === "function"
            ? loadedModule.setup
            : null;

    if (!initialize) {
      throw new TypeError(
        `Moduł ${mod} nie eksportuje funkcji startowej. Typ eksportu: ${typeof loadedModule}`
      );
    }

    initialize(client);
    console.log(`✅ Moduł załadowany: ${mod}`);
  } catch (err) {
    console.error(`❌ Błąd modułu ${mod}:`, err?.stack || err);
  }
}

// =====================================
// READY
// =====================================

client.once(
  Events.ClientReady,
  async () => {

    try {

      console.log(
        `✅ Zalogowano jako ${client.user.tag}`
      );

      const commands = [

        // =====================================
        // RESET
        // =====================================

        new SlashCommandBuilder()

          .setName("reset")

          .setDescription(
            "Restartuje bota"
          )

          .setDefaultMemberPermissions(
            PermissionFlagsBits.Administrator
          ),

        new SlashCommandBuilder()

          .setName("panelklienta")

          .setDescription(
            "Wyślij ponownie Panel Klienta"
          )

          .setDefaultMemberPermissions(
            PermissionFlagsBits.Administrator
          ),

        // =====================================
        // INVITES
        // =====================================

        new SlashCommandBuilder()

          .setName("invites")

          .setDescription(
            "Sprawdź swoje zaproszenia"
          ),

        new SlashCommandBuilder()

          .setName("topinvites")

          .setDescription(
            "Ranking zaproszeń"
          ),

        new SlashCommandBuilder()

          .setName("myinvite")

          .setDescription(
            "Twój link zaproszenia"
          ),

        new SlashCommandBuilder()

          .setName("checkinvites")

          .setDescription(
            "Sprawdź zaproszenia użytkownika"
          )

          .addUserOption(o =>

            o.setName("osoba")

              .setDescription(
                "Użytkownik"
              )

              .setRequired(true)
          ),

        new SlashCommandBuilder()

          .setName("testinvite")

          .setDescription(
            "Dodaj testowe zaproszenia"
          )

          .addUserOption(o =>

            o.setName("osoba")

              .setDescription(
                "Użytkownik"
              )

              .setRequired(true)
          )

          .addIntegerOption(o =>

            o.setName("ilosc")

              .setDescription(
                "Ilość"
              )

              .setRequired(true)
          ),

        // =====================================
        // LC
        // =====================================

        new SlashCommandBuilder()

          .setName("lc")

          .setDescription(
            "Legit check template"
          ),

        // =====================================
        // PRZEJMIJ
        // =====================================

        new SlashCommandBuilder()

          .setName("przejmij")

          .setDescription(
            "Przejmij ticket"
          )

          .addUserOption(o =>

            o.setName("uzytkownik")

              .setDescription(
                "Klient"
              )

              .setRequired(true)
          ),

        new SlashCommandBuilder()

          .setName("odprzyjmij")

          .setDescription(
            "Oddaj ticket"
          ),

        // =====================================
        // GIVEAWAY
        // =====================================

        new SlashCommandBuilder()

          .setName("giveaway")

          .setDescription(
            "Stwórz giveaway"
          )

          .addStringOption(o =>

            o.setName("nagroda")

              .setDescription(
                "Nagroda"
              )

              .setRequired(true)
          )

          .addStringOption(o =>

            o.setName("czas")

              .setDescription(
                "Np 10m / 1h / 1d"
              )

              .setRequired(true)
          )

          .addIntegerOption(o =>

            o.setName("winnerzy")

              .setDescription(
                "Ilość winnerów"
              )

              .setRequired(true)
          )

          .addRoleOption(o =>

            o.setName("rola")

              .setDescription(
                "Wymagana rola"
              )

              .setRequired(false)
          )

          .addIntegerOption(o =>

            o.setName("bonus")

              .setDescription(
                "Bonusowe losy"
              )

              .setRequired(false)
          ),


        new SlashCommandBuilder()

          .setName("uczestnicy")

          .setDescription(
            "Sprawdź kto bierze udział w giveaway"
          )

          .addStringOption(o =>

            o.setName("id")

              .setDescription(
                "ID giveaway"
              )

              .setRequired(true)
          ),


        new SlashCommandBuilder()

          .setName("autolc")

          .setDescription(
            "Automatyczne LC przez webhook"
          )

          .addUserOption(o =>
            o.setName("uzytkownik")
              .setDescription("Za kogo wysłać")
              .setRequired(true)
          )

          .addStringOption(o =>
            o.setName("tekst")
              .setDescription("Treść legit check")
              .setRequired(true)
          ),

        // =====================================
        // BLACKLISTA
        // =====================================

        new SlashCommandBuilder()

          .setName("blacklista")

          .setDescription(
            "Dodaj użytkownika do blacklisty"
          )

          .addUserOption(o =>
            o.setName("uzytkownik")
              .setDescription("Użytkownik do zablokowania")
              .setRequired(true)
          )

          .addStringOption(o =>
            o.setName("powod")
              .setDescription("Powód dodania do blacklisty")
              .setMaxLength(1000)
              .setRequired(true)
          ),

        new SlashCommandBuilder()

          .setName("usunblacklista")

          .setDescription(
            "Usuń użytkownika z blacklisty"
          )

          .addUserOption(o =>
            o.setName("uzytkownik")
              .setDescription("Użytkownik do odblokowania")
              .setRequired(true)
          )

          .addStringOption(o =>
            o.setName("powod")
              .setDescription("Opcjonalny powód usunięcia")
              .setMaxLength(1000)
              .setRequired(false)
          ),

        // =====================================
        // ON-HAND
        // =====================================

        new SlashCommandBuilder()

          .setName("on-hand")

          .setDescription(
            "Opublikuj produkt dostępny od ręki"
          )

          .addStringOption(o =>

            o.setName("produkt")

              .setDescription(
                "Nazwa dostępnego produktu"
              )

              .setMinLength(1)

              .setMaxLength(80)

              .setRequired(true)
          )

          .addIntegerOption(o =>

            o.setName("ilosc")

              .setDescription(
                "Dostępna ilość"
              )

              .setMinValue(1)

              .setMaxValue(999999)

              .setRequired(true)
          )

          .addStringOption(o =>

            o.setName("cena")

              .setDescription(
                "Cena, np. 60 lub 60 PLN"
              )

              .setMinLength(1)

              .setMaxLength(40)

              .setRequired(true)
          )

          .addBooleanOption(o =>

            o.setName("negocjacja")

              .setDescription(
                "Czy cena podlega negocjacji?"
              )

              .setRequired(true)
          )

          .addStringOption(o =>

            o.setName("opis")

              .setDescription(
                "Opcjonalny dodatkowy opis ogłoszenia"
              )

              .setMaxLength(500)

              .setRequired(false)
          ),

        // =====================================
        // REROLL
        // =====================================

        new SlashCommandBuilder()

          .setName("reroll")

          .setDescription(
            "Reroll giveaway"
          )

          .addStringOption(o =>

            o.setName("id")

              .setDescription(
                "ID giveaway"
              )

              .setRequired(true)
          )

      ].map(c => c.toJSON());

      const rest =
        new REST({
          version: "10"
        }).setToken(TOKEN);

      const applicationId = CLIENT_ID || client.user.id;
      const guildId = GUILD_ID || client.guilds.cache.first()?.id;

      if (!guildId) {
        throw new Error("Bot nie znajduje żadnego serwera do wdrożenia komend.");
      }

      await rest.put(

        Routes.applicationGuildCommands(
          applicationId,
          guildId
        ),

        {
          body: commands
        }
      );

      console.log(
        "✅ Slash commands deployed"
      );

    } catch (err) {

      console.log(
        "❌ READY ERROR:",
        err
      );
    }
  }
);

// =====================================
// RESET COMMAND
// =====================================

client.on(
  Events.InteractionCreate,
  async interaction => {

    try {

      if (
        !interaction.isChatInputCommand()
      ) return;

      // RESET

      if (
        interaction.commandName ===
        "reset"
      ) {

        if (
          !interaction.member.roles.cache.has(
            OWNER_ROLE_ID
          )
        ) {

          return interaction.reply({

            content:
              `${EMOJI.noAnimated} Brak permisji.`,

            flags: 64
          });
        }

        await interaction.reply({

          content:
            `${EMOJI.settings} Restart bota...`,

          flags: 64
        });

        setTimeout(
          () => process.exit(0),
          1000
        );
      }

    } catch (err) {

      console.log(
        "❌ Interaction error:",
        err
      );
    }
  }
);

// =====================================
// ERRORS
// =====================================

process.on(
  "unhandledRejection",
  err => {

    console.log(
      "❌ UnhandledRejection:",
      err
    );
  }
);

process.on(
  "uncaughtException",
  err => {

    console.log(
      "❌ UncaughtException:",
      err
    );
  }
);

// =====================================
// LOGIN
// =====================================

client.login(TOKEN);
