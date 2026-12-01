interface TelegramUpdate {
	message?: {
		text?: string;
		from?: { id: number; is_bot: boolean };
		chat: { id: number };
	};
}

export async function routeTelegramWebhooksRequest(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response | undefined> {
	let url = new URL(request.url);
	if (url.pathname !== "/webhooks/telegram") {
		return Promise.resolve(undefined);
	}

	let headers = new Headers(request.headers);
	let tgSecret = headers.get("X-Telegram-Bot-Api-Secret-Token");
	if (!tgSecret || tgSecret !== env.TG_SECRET) {
		return Promise.resolve(new Response("Not found", { status: 404 }));
	}

	const update = await request.json<TelegramUpdate>();

	if (update.message && update.message.from && !update.message.from.is_bot) {
		const chatId = update.message.chat.id;
		const allowedChats = JSON.parse(env.CHAT_IDS || "[]") as number[];
		if (allowedChats.includes(chatId)) {
			let agentId = env.Assistant.idFromName(
				String(update.message.chat.id),
			);
			ctx.waitUntil(
				env.Assistant.get(agentId).askTelegram(
					update.message.chat.id,
					JSON.stringify(update.message.from),
					update.message.text ?? "",
				),
			);
		}
	}

	return Promise.resolve(new Response("OK", { status: 200 }));
}