> [!WARNING]
> This project is for learning purposes only. Do not use in production.

# Sleep Tracking agent

This is sample exercise agent for tracking sleep using Telegram Bot. It's primary use case is to let agent do a bookkeeping based on free-text messages of the users.

# Architecture

I have a private Telegram Bot that was added to a dedicated group with my family. When message is written to a group telegram sends a webhook to my agent's `/webhooks/telegram` endpoint. Once worker verified a Telegram secret of my bot, it then sends the message to the Durable Agent who processes the message. The decision to reply is delegated to the model and it was given a tool for replying in Telegram.
Although the main use case and skill of the durable agent is to track sleep, the agent can be used for any purposes by the chat members (trusted users) and utilize the file system as they please.

## AI usage

While making this project I was mainly following [Cloudflare Agents Docs](https://developers.cloudflare.com/agents) and used Web Chat AI for follow-up questions. The full list of questions is in PROMPTS.md. The choice to not use local agentic development was just so I can learn how to do this the first time.
