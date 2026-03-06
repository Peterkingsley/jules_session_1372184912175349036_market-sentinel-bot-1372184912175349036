const { getLatestNews } = require('./news');
const { getPrice } = require('./crypto');
const { generateReply } = require('./ai');
const { isPaused, setPaused } = require('./storage');

const setupCommands = (bot) => {
    bot.start((ctx) => {
        const username = ctx.from.first_name || ctx.from.username || null;
        const welcomeMsg = username
            ? `gm ${username}. You just joined the training ground for Africa's next DeFi traders. Ask me prices with /p <coin> — or just chat.`
            : `gm. You just joined the training ground for Africa's next DeFi traders. Ask me prices with /p <coin> — or just chat.`;
        ctx.reply(welcomeMsg);
    });

    bot.command('p', async (ctx) => {
        const coin = ctx.message.text.split(' ')[1];
        if (!coin) return ctx.reply("Drop a coin name after /p — e.g. /p bitcoin");

        await ctx.sendChatAction('typing');
        const data = await getPrice(coin);
        if (data) {
            const raw = `${coin.toUpperCase()} is at $${data.price} with a 24h change of ${data.change}%`;
            const flavored = await generateReply([], raw);
            ctx.reply(flavored, { reply_to_message_id: ctx.message.message_id });
        } else {
            ctx.reply("Can't find that coin. Try the full name — e.g. /p bitcoin or /p solana");
        }
    });

    bot.command('news', async (ctx) => {
        if (isPaused() && ctx.chat.type !== 'private') {
            return ctx.reply("News posts are paused in this group right now.");
        }

        await ctx.sendChatAction('typing');
        const news = await getLatestNews();
        if (news) {
            let sentimentStr = '';
            if (news.votes) {
                const { positive, negative, important } = news.votes;
                if (positive > 0 || negative > 0 || important > 0) {
                    sentimentStr = ` Sentiment: +${positive || 0}/-${negative || 0}, Importance: ${important || 0}.`;
                }
            }
            const raw = `Latest news: "${news.title}" from ${news.domain}.${sentimentStr} Panic score: ${news.panic_score || 'N/A'}`;
            const flavored = await generateReply([], raw);
            ctx.reply(`${flavored}\n\n${news.url}`, {
                disable_web_page_preview: false,
                reply_to_message_id: ctx.message.message_id
            });
        } else {
            ctx.reply("News wires are quiet right now. Check back shortly.");
        }
    });

    bot.command('setbroadcast', (ctx) => {
        ctx.reply(`Group registered for market reports and alerts. Reports go out Mon, Tue, Wed. Stay tuned.`);
    });

    bot.command('pausenews', async (ctx) => {
        if (ctx.chat.type !== 'private') {
            try {
                const admins = await ctx.getChatAdministrators();
                const isAdmin = admins.some(a => a.user.id === ctx.from.id);
                if (!isAdmin) return ctx.reply("Admins only.");
            } catch (err) {
                console.error('Error checking admin status:', err.message);
                if (ctx.chat.type !== 'channel') return ctx.reply("Could not verify admin status.");
            }
        }
        setPaused(true);
        ctx.reply("Automated news posts paused.");
    });

    bot.command('resumenews', async (ctx) => {
        if (ctx.chat.type !== 'private') {
            try {
                const admins = await ctx.getChatAdministrators();
                const isAdmin = admins.some(a => a.user.id === ctx.from.id);
                if (!isAdmin) return ctx.reply("Admins only.");
            } catch (err) {
                console.error('Error checking admin status:', err.message);
                if (ctx.chat.type !== 'channel') return ctx.reply("Could not verify admin status.");
            }
        }
        setPaused(false);
        ctx.reply("Automated news posts resumed.");
    });

    bot.command('testai', async (ctx) => {
        const text = ctx.message.text.split(' ').slice(1).join(' ');
        if (!text) return ctx.reply("Usage: /testai <message>");

        await ctx.sendChatAction('typing');
        const response = await generateReply([], text);
        ctx.reply(response);
    });

    bot.on('text', async (ctx) => {
        // Only respond to non-command messages in private chats
        if (ctx.chat.type === 'private' && !ctx.message.text.startsWith('/')) {
            await ctx.sendChatAction('typing');
            try {
                const response = await generateReply([], ctx.message.text);
                ctx.reply(response);
            } catch (err) {
                console.error('Error generating reply:', err.message);
                ctx.reply("The wires are a bit crossed. Try again in a second.");
            }
        }
    });
};

module.exports = { setupCommands };
