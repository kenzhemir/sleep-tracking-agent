# Sleep Tracking Agent

An AI-powered Telegram assistant built on **Cloudflare Workers**, **Durable Objects (SQLite)**, **Workers AI**, and the **Cloudflare Agents SDK**. It listens to free-text messages in a private Telegram chat, tracks sleep sessions in a persistent per-chat workspace (`sleeplog.csv`), and responds only when appropriate via tool calling.

## Architecture

```text
Telegram User / Group
        │  HTTPS POST /webhooks/telegram
        ▼
Cloudflare Worker (src/index.ts, src/telegram-routes.ts)
  • Constant-time X-Telegram-Bot-Api-Secret-Token verification
  • Chat ID allowlist (CHAT_IDS) + bot/non-text filtering
  • Returns 200 OK immediately; dispatches via ctx.waitUntil()
        │  DO RPC: askTelegram(chatId, from, text, updateId)
        ▼
Assistant Durable Object (SQLite-backed, 1 instance per chatId)
  • SQLite deduplication on Telegram update_id (7-day TTL)
  • PiHarness + Lifecycle (agents/harness/pi) for conversation state
  • Workspace (@cloudflare/computer) persisting sleeplog.csv in DO storage
  • Skills: sleep-tracker (src/sleep-tracking-skill.ts)
  • Tools: workspace filesystem tools + sendMessageToTelegram (allowlist-enforced)
        │
        ▼
Workers AI (@cf/ibm-granite/granite-4.0-h-micro)
```

### Design Decisions & Trade-offs

- **Per-chat Durable Object isolation (`idFromName(String(chatId))`)**: Each Telegram chat gets its own SQLite-backed Durable Object for conversation history, update deduplication, and virtual filesystem (`Workspace`).
- **Fast webhook ACK + `update_id` deduplication**: Telegram retries webhooks if a handler takes too long and guarantees at-least-once delivery. Returning `200 OK` immediately with `ctx.waitUntil()` prevents webhook timeouts, while a SQLite table (`processed_telegram_updates`) inside the Durable Object prevents duplicate responses on retries.
- **Defense in depth**: The webhook secret is verified with `crypto.subtle.timingSafeEqual`, incoming updates are filtered against `CHAT_IDS`, the HTTP agent routing endpoint is not exposed publicly, and `sendMessageToTelegram` enforces the `CHAT_IDS` allowlist before calling the Telegram Bot API.
- **Model choice**: Uses `@cf/ibm-granite/granite-4.0-h-micro` on Workers AI for low-latency, low-cost tool calling, keeping background webhook execution fast. The model can be swapped in `src/index.ts` (e.g., to Llama 3.3 on Workers AI).
- **Prototype scope**: Intended for private/trusted chats rather than multi-tenant production use; for production scale, long-running multi-step turns should be offloaded to Cloudflare Workflows or DO alarms rather than `ctx.waitUntil()`.

## Local Development

### Prerequisites

- Node.js 20+
- A Cloudflare account (for Workers AI binding during `wrangler dev` / deploy)
- A Telegram bot token from [@BotFather](https://t.me/BotFather)

### Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.dev.vars` file in the project root:
   ```dotenv
   TG_SECRET=your-random-webhook-secret
   BOT_TOKEN=123456:your-telegram-bot-token
   CHAT_IDS=[123456789]
   ```

3. Start the local dev server:
   ```bash
   npm run dev
   ```

4. Simulate a Telegram webhook locally:
   ```bash
   curl -X POST http://localhost:8787/webhooks/telegram \
     -H "Content-Type: application/json" \
     -H "X-Telegram-Bot-Api-Secret-Token: your-random-webhook-secret" \
     -d '{
       "update_id": 1001,
       "message": {
         "text": "Went to bed at 23:30 and woke up at 07:15, slept great (4/5)",
         "from": { "id": 1, "is_bot": false, "first_name": "Alex" },
         "chat": { "id": 123456789 }
       }
     }'
   ```

5. Run typechecks and tests:
   ```bash
   npx tsc --noEmit
   npx tsc -p test/tsconfig.json --noEmit
   npm test
   ```

## Deployment

1. Configure secrets in Cloudflare:
   ```bash
   npx wrangler secret put TG_SECRET
   npx wrangler secret put BOT_TOKEN
   npx wrangler secret put CHAT_IDS
   ```

2. Deploy the Worker:
   ```bash
   npm run deploy
   ```

3. Register the Telegram webhook:
   ```bash
   curl -X POST "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
     -H "Content-Type: application/json" \
     -d "{
       \"url\": \"https://<your-worker-subdomain>.workers.dev/webhooks/telegram\",
       \"secret_token\": \"${TG_SECRET}\"
     }"
   ```

## AI Usage

While building the initial version of this project, I followed the [Cloudflare Agents Docs](https://developers.cloudflare.com/agents) and used Web Chat AI for targeted follow-up questions so I could learn the platform hands-on. Later, I used an AI coding assistant to cross-check the repository against assignment requirements and harden webhook handling, deduplication, tests, and documentation. The prompt history is recorded in [`PROMPTS.md`](./PROMPTS.md).
