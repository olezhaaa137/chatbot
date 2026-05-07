const TelegramBot = require("node-telegram-bot-api");
const axios = require("axios");

const TOKEN = "";
const bot = new TelegramBot(TOKEN, { polling: true });

// все пользователи
const users = {};

// ===== меню =====
function mainMenu(chatId) {
    bot.sendMessage(chatId, "Меню:", {
        reply_markup: {
            keyboard: [
                ["📅 Выбрать дату"],
                ["🔄 Рестарт", "⛔ Стоп"]
            ],
            resize_keyboard: true
        }
    });
}

// ===== старт =====
bot.onText(/\/start/, (msg) => {
    mainMenu(msg.chat.id);
});

// ===== рестарт =====
bot.onText(/🔄 Рестарт/, (msg) => {
    const chatId = msg.chat.id;
    delete users[chatId];
    bot.sendMessage(chatId, "🔄 Сброшено");
    mainMenu(chatId);
});

// ===== стоп =====
bot.onText(/⛔ Стоп/, (msg) => {
    const chatId = msg.chat.id;
    delete users[chatId];
    bot.sendMessage(chatId, "⛔ Остановлено");
});

// ===== логика сообщений =====
bot.on("message", async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    if (!text) return;

    if (text === "📅 Выбрать дату") {
        users[chatId] = { step: "date" };
        bot.sendMessage(chatId, "Введи дату: 22.04.2026");
        return;
    }

    // ввод даты
    if (users[chatId]?.step === "date") {
        const date = text;
        const apiDate = date.split(".").reverse().join("-");

        try {
            const response = await axios.get("https://buspro.by/api/trip", {
                params: {
                    "s[company_id]": 35,
                    "s[city_departure_id]": 519,
                    "s[city_destination_id]": 522,
                    "s[date_departure]": apiDate,
                    "actual": 1
                }
            });

            const trips = response.data;

            users[chatId] = {
                step: "choose_time",
                date,
                apiDate,
                times: [],
                notified: new Set()
            };

            const buttons = trips.map(t => [t.timeDeparture]);

            bot.sendMessage(chatId, "Выбери время и нажми ✅ Готово", {
                reply_markup: {
                    keyboard: [...buttons, ["✅ Готово"]],
                    resize_keyboard: true
                }
            });

        } catch (e) {
            bot.sendMessage(chatId, "Ошибка загрузки");
        }

        return;
    }

    // выбор времени
    if (users[chatId]?.step === "choose_time") {

        if (text === "✅ Готово") {
            if (!users[chatId].times.length) {
                bot.sendMessage(chatId, "Выбери хотя бы одно время");
                return;
            }

            users[chatId].step = "watching";

            bot.sendMessage(chatId, "🚀 Мониторинг запущен");
            return;
        }

        if (!users[chatId].times.includes(text)) {
            users[chatId].times.push(text);
            bot.sendMessage(chatId, `Добавлено: ${text}`);
        }

        return;
    }
});


// =========================
// 🔥 ГЛОБАЛЬНЫЙ ЦИКЛ
// =========================

setInterval(async () => {
    try {

        // группируем пользователей по дате
        const usersByDate = {};

        for (let chatId in users) {
            const user = users[chatId];

            if (user.step !== "watching") continue;

            if (!usersByDate[user.apiDate]) {
                usersByDate[user.apiDate] = [];
            }

            usersByDate[user.apiDate].push({ chatId, user });
        }

        // делаем 1 запрос на дату
        for (let date in usersByDate) {

            const response = await axios.get("https://buspro.by/api/trip", {
                params: {
                    "s[company_id]": 35,
                    "s[city_departure_id]": 519,
                    "s[city_destination_id]": 522,
                    "s[date_departure]": date,
                    "actual": 1
                }
            });

            const trips = response.data;

            for (let { chatId, user } of usersByDate[date]) {

                for (let trip of trips) {
                    const time = trip.timeDeparture;
                    const free = trip.freePlaces;

                    if (user.times.includes(time) && free > 0) {

                        if (!user.notified.has(time)) {

                            bot.sendMessage(
                                chatId,
                                `🔥 Есть места!\n📅 ${user.date}\n⏰ ${time}\n💺 ${free}`
                            );

                            user.notified.add(time);
                        }
                    }
                }
            }
        }

    } catch (e) {
        console.log("Ошибка цикла:", e.message);
    }

}, 500);