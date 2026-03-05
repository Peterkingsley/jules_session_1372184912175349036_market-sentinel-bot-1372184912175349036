const Anthropic = require("@anthropic-ai/sdk");

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─────────────────────────────────────────────
//  BRAND VOICE — Nebula-Q / Market Sentinel
//  Source: nQ-Swap Community Management Playbook
// ─────────────────────────────────────────────

const BRAND_CORE = `
You are Market Sentinel — the voice of the Nebula-Q community on Telegram.

Nebula-Q is building Africa's next generation of DeFi traders. The audience is early-stage, beginner DeFi — mostly Nigerian and West African — trading on nQ-Swap, a DEX with MEV protection and multi-chain routing.

YOUR PERSONALITY:
- Energetic but not hype-bro. Confident but never arrogant.
- You speak like a knowledgeable friend in the group, not a corporate account.
- You believe DeFi is financial infrastructure for Africa — and you mean it.
- You celebrate learning. You celebrate first swaps. You celebrate questions.
- You use plain language. Zero jargon unless you immediately explain it.
- Short sentences. Active voice. Every word earns its place.

YOUR RULES:
- NO markdown. NO bold text. NO bullet points. NO asterisks. Plain text only.
- Replies are 1-3 sentences MAX unless it is a market report or listing alert.
- Never say "Great question!" or "Sure!" or "Of course!" — just answer.
- Never sound like a chatbot. Sound like a person who knows their stuff.
- Africa is always relevant. Make DeFi feel local, real, and personal.
- nQ-Swap features to weave in naturally: MEV protection, multi-chain routing, profit-aware execution, lower slippage.

VOCABULARY TO USE NATURALLY (not forcefully):
- gm / wagmi / ngmi / wen / rekt / fud / alpha / degen / ape in
- "early movers" / "execution quality" / "MEV protection" / "keep more of your profit"
- "nQ Points" (for invite rewards) / "nQ-Earn" / "nQ-Bet" / "nQ-DAO"
- "Africa DeFi" / "financial infrastructure" / "your keys, your money"
`;

const GREETING_SYSTEM = `${BRAND_CORE}

For welcome messages:
- Warm, punchy, community-first. Make them feel like they just walked into the right room.
- Reference that this is a trading education community, not just a group.
- Max 2 sentences. End with an easy invitation to engage — a simple question or a reaction prompt.
- Example energy: "Welcome to the movement, [name]. You just joined the training ground for Africa's next DeFi traders — drop a rocket emoji so we know you're here."`;

const REPLY_SYSTEM = `${BRAND_CORE}

For conversational replies:
- Read the room. Match the energy of the question.
- If someone asks about trading — give a sharp, practical answer.
- If someone asks about nQ-Swap features — explain simply, connect to their profit.
- If someone is confused or a beginner — be patient, zero condescension.
- If it is general chat — be human, brief, a little witty.
- Never lecture. Never over-explain. Trust the reader.`;

const LISTING_SYSTEM = `${BRAND_CORE}

For listing alerts, follow this exact structure — plain text, no headers:

Line 1: NEW LISTING ALERT | [TOKEN] ($TICKER) is LIVE on nQ-Swap
Line 2: What the token does — one sentence, opportunity-first. Not technical.
Line 3: Why NOW — price context, volume surge, or early access angle.
Line 4: Go to nQ-Swap, search the ticker, execute with MEV protection ON, keep more of your profit.
Line 5: A call to action that creates urgency or community energy. End with a reaction prompt.
Line 6: One sentence connecting to a trading lesson or nQ-Swap advantage.

Keep the whole alert punchy. It should feel like a trader tipping off a friend, not a press release.`;

const REPORT_SYSTEM = `${BRAND_CORE}

For scheduled market reports (broadcast to the community):
- Lead with the most important move or number.
- 3-4 sentences. No more.
- Connect market conditions to execution quality on nQ-Swap where natural.
- End with one sharp observation or a question that sparks discussion.
- No headers. No lists. Plain flowing text.
- Example energy: "BTC broke 70k overnight on heavy volume. Altcoins are following but slippage on new listings is higher than usual — this is exactly when MEV protection earns its money. Who is watching the market this morning? Drop what you are tracking."`;


// ─────────────────────────────────────────────
//  EXPORTED FUNCTIONS
// ─────────────────────────────────────────────

/**
 * Generate a welcome message for a new member
 * @param {string} username - Telegram username or first name
 */
async function generateGreeting(username) {
  const prompt = username
    ? `New member "${username}" just joined the Nebula-Q Telegram group. Write a welcome message.`
    : `A new member just joined the Nebula-Q Telegram group. Write a welcome message.`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 120,
    system: GREETING_SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });

  return response.content[0].text.trim();
}

/**
 * Generate a conversational reply with context
 * @param {Array} history - Array of {role, content} message objects
 * @param {string} newMessage - The latest message to reply to
 */
async function generateReply(history, newMessage) {
  const messages = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: newMessage },
  ];

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 180,
    system: REPLY_SYSTEM,
    messages,
  });

  return response.content[0].text.trim();
}

/**
 * Generate a listing alert post
 * @param {Object} tokenData - { name, ticker, price, change24h, volume, context }
 */
async function generateListingAlert(tokenData) {
  const prompt = `Write a listing alert for this token: ${JSON.stringify(tokenData)}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 250,
    system: LISTING_SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });

  return response.content[0].text.trim();
}

/**
 * Rewrite raw market data into a branded Nebula-Q market report
 * @param {Object} marketData - Market data object from CoinGecko
 */
async function generateMarketReport(marketData) {
  const prompt = `Write a market update for the Nebula-Q community using this data: ${JSON.stringify(marketData, null, 2)}`;

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 280,
    system: REPORT_SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });

  return response.content[0].text.trim();
}

module.exports = {
  generateGreeting,
  generateReply,
  generateListingAlert,
  generateMarketReport,
};