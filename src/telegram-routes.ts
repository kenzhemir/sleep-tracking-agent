import { parseAllowedChatIds, timingSafeEqual } from "./security";

export interface TelegramUpdate {
	update_id?: number;
	message?: {
		text?: string;
		from?: {
			id: number;
			is_bot: boolean;
			first_name?: string;
			username?: string;
		};
		chat: { id: number };
	};
}

export async function routeTelegramWebhooksRequest(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response | undefined> {
	const url = new URL(request.url);
	if (url.pathname !== "/webhooks/telegram") {
		return undefined;
	}

	if (request.method !== "POST") {
		return new Response("Method Not Allowed", {
			status: 405,
			headers: { Allow: "POST" },
		});
	}

	const tgSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
	if (
		!tgSecret ||
		!env.TG_SECRET ||
		!timingSafeEqual(tgSecret, env.TG_SECRET)
	) {
		return new Response("Not found", { status: 404 });
	}

	let update: TelegramUpdate;
	try {
		update = await request.json<TelegramUpdate>();
	} catch {
		return new Response("Bad Request", { status: 400 });
	}

	const message = update.message;
	const text = message?.text?.trim();
	if (message && message.from && !message.from.is_bot && text) {
		const chatId = message.chat.id;
		const allowedChats = parseAllowedChatIds(env.CHAT_IDS);
		if (allowedChats.includes(chatId)) {
			const agentId = env.Assistant.idFromName(String(chatId));
			ctx.waitUntil(
				env.Assistant.get(agentId)
					.askTelegram(
						chatId,
						JSON.stringify(message.from),
						text,
						update.update_id,
					)
					.catch((err) => {
						console.error(
							`Failed to process Telegram update ${update.update_id ?? "unknown"} for chat ${chatId}:`,
							err,
						);
					}),
			);
		}
	}

	return new Response("OK", { status: 200 });
}