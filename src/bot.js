const { addChat, removeChat, isPaused, isDeactivated } = require('./storage');
const http = require('http');
require('dotenv').config();
const { Telegraf } = require('telegraf');
const { setupCommands } = require('./commands');
const { generateGreeting, generateReply } = require('./ai');
const { initScheduler } = require('./scheduler');
const { getPrice, getTrendingCoins, getRandomMarketData } = require('./crypto');
const { startMonitoring } = require('./monitor');
const { getLatestNews } = require('./news');
const { handleMoralisWebhook } = require('./services/autoWhaleAlerts');

if (!process.env.BOT_TOKEN) {
    console.error('BOT_TOKEN is missing in .env file');
    process.exit(1);
}

// --- DEACTIVATION CHECK ---
if (isDeactivated()) {
    console.log('Bot is DEACTIVATED. Running minimal health-check server only.');
    const PORT = process.env.PORT || 10000;
    const server = http.createServer((req, res) => {
        res.writeHead(200);
        res.end('Bot Deactivated');
    });
    server.listen(PORT, () => {
        console.log(`Deactivated health-check server listening on port ${PORT}`);
    });
    return;
}

const bot = new Telegraf(process.env.BOT_TOKEN);

// 0. Middleware to track all active chats
bot.use(async (ctx, next) => {
    if (ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup' || ctx.chat.type === 'channel')) {
        addChat(ctx.chat.id);
    }
    return next();
});

// Track when the bot is added or removed from a chat
bot.on('my_chat_member', (ctx) => {
    const status = ctx.myChatMember.new_chat_member.status;
    if (status === 'member' || status === 'administrator') {
        addChat(ctx.chat.id);
    } else if (status === 'kicked' || status === 'left') {
        removeChat(ctx.chat.id);
    }
});

// Cache market snippets to avoid rate limits during high-traffic greetings
let cachedMarketSnippet = null;
let lastCacheTime = 0;

async function getOptimizedMarketSnippet() {
    const now = Date.now();
    if (cachedMarketSnippet && (now - lastCacheTime < 300000)) {
        return cachedMarketSnippet;
    }
    try {
        const btc = await getPrice('bitcoin');
        cachedMarketSnippet = btc ? `BTC is at $${btc.price} (${btc.change}% 24h).` : 'The market is moving.';
        lastCacheTime = now;
        return cachedMarketSnippet;
    } catch (e) {
        return cachedMarketSnippet || 'The charts are looking interesting today.';
    }
}

// 1. Setup Commands
setupCommands(bot);

// 2. New Member Handler
bot.on('new_chat_members', async (ctx) => {
    try {
        const newMembers = ctx.message.new_chat_members;
        const botInfo = await ctx.telegram.getMe();

        const isBotAdded = newMembers.some(member => member.id === botInfo.id);

        if (isBotAdded) {
            let welcomeText;
            try {
                welcomeText = await generateGreeting(ctx.chat.title || null);
            } catch (aiErr) {
                welcomeText = `gm. Market Sentinel is live in ${ctx.chat.title || 'this group'}. Nebula-Q training ground is open — use /p <coin> for prices.`;
            }
            return ctx.reply(welcomeText);
        }

        // Filter out bots
        const humanMembers = newMembers.filter(m => !m.is_bot);
        if (!humanMembers.length) return;

        await ctx.sendChatAction('typing');

        // Build context data for the greeting
        let contextData = '';
        const sources = isPaused() ? ['price', 'trending'] : ['price', 'news', 'trending'];
        const selectedSource = sources[Math.floor(Math.random() * sources.length)];

        try {
            if (selectedSource === 'price') {
                const coin = await getRandomMarketData();
                contextData = coin
                    ? `${coin.name} (${coin.symbol}) is at $${coin.price}, ${coin.change}% in the last 24h.`
                    : await getOptimizedMarketSnippet();
            } else if (selectedSource === 'news') {
                const news = await getLatestNews();
                contextData = news
                    ? `Latest: "${news.title}" from ${news.domain}.`
                    : await getOptimizedMarketSnippet();
            } else if (selectedSource === 'trending') {
                const trending = await getTrendingCoins();
                if (trending && trending.length > 0) {
                    const pick = trending[Math.floor(Math.random() * trending.length)];
                    contextData = `${pick.name} (${pick.symbol}) is trending on CoinGecko right now.`;
                } else {
                    contextData = await getOptimizedMarketSnippet();
                }
            }
        } catch (fetchErr) {
            console.error('Data fetch error in greeting:', fetchErr.message);
            contextData = await getOptimizedMarketSnippet();
        }

        // Build names string for the greeting
        const names = humanMembers
            .map(m => m.username ? `@${m.username}` : m.first_name)
            .join(', ');

        // Generate greeting using the Nebula-Q brand voice
        let greetingText;
        try {
            const prompt = `New members just joined the Nebula-Q Telegram group: ${names}. Market context: ${contextData}. Write a welcome message greeting them by name.`;
            greetingText = await generateReply([], prompt);
        } catch (aiErr) {
            console.error('AI greeting error:', aiErr.message);
            greetingText = `gm ${names}. Welcome to Nebula-Q — the training ground for Africa's next DeFi traders. Use /p <coin> to check prices.`;
        }

        await ctx.reply(greetingText);

    } catch (error) {
        console.error('Greeting error:', error.message);
        ctx.reply("gm. Welcome to Nebula-Q. Use /p <coin> to check prices.").catch(() => {});
    }
});

// 3. Background Tasks
initScheduler(bot);
startMonitoring(bot);

// --- SERVER SETUP ---
const PORT = process.env.PORT || 10000;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;

const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/webhook') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const update = JSON.parse(body);
                bot.handleUpdate(update, res);
            } catch (err) {
                console.error('Webhook processing error:', err);
                res.statusCode = 500;
                res.end();
            }
        });
        return;
    }

    if (req.method === 'POST' && req.url === '/moralis-webhook') {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                await handleMoralisWebhook(bot, data);
                res.statusCode = 200;
                res.end('OK');
            } catch (err) {
                console.error('Moralis webhook error:', err);
                res.statusCode = 500;
                res.end();
            }
        });
        return;
    }

    res.writeHead(200);
    res.end('Bot Active');
});

server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
    if (RENDER_EXTERNAL_URL) {
        bot.telegram.setWebhook(`${RENDER_EXTERNAL_URL}/webhook`, {
            drop_pending_updates: true
        }).then(() => console.log('Webhook configured.'));
    } else {
        bot.launch().then(() => console.log('Bot started via polling.'));
    }
});