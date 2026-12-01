import { ToolRegistration } from "@earendil-works/pi-durable";

const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

/**
 * This tool was generated with assistance from Gemini 4 Hydrogen
 * and hardened with chatId allowlist and input validation.
 */
export function createSendTelegramMessageTool(
	botToken: string,
	allowedChatIds: number[],
): ToolRegistration {
	return {
		name: "sendMessageToTelegram",
		description: "Send a text message to a Telegram chat.",
		parameters: {
			type: "object",
			properties: {
				chatId: {
					type: "number",
					description: "Target Telegram chat ID",
				},
				text: {
					type: "string",
					description: "Message text (max 4096 chars)",
				},
			},
			required: ["chatId", "text"],
		},
		execute: async ({ chatId, text }: { chatId: number; text: string }) => {
			if (!allowedChatIds.includes(chatId)) {
				return {
					isError: true,
					output: [{
						type: "text",
						text: `Target chatId ${chatId} is not in the allowed chat list.`,
					}],
				};
			}

			const trimmed = text.trim();
			if (!trimmed) {
				return {
					isError: true,
					output: [{
						type: "text",
						text: "Message text must not be empty.",
					}],
				};
			}

			if (trimmed.length > TELEGRAM_MAX_MESSAGE_LENGTH) {
				return {
					isError: true,
					output: [{
						type: "text",
						text: `Message text exceeds Telegram's ${TELEGRAM_MAX_MESSAGE_LENGTH}-character limit.`,
					}],
				};
			}

			try {
				const res = await fetch(
					`https://api.telegram.org/bot${botToken}/sendMessage`,
					{
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ chat_id: chatId, text: trimmed }),
					},
				);

				if (!res.ok) {
					const err = await res.text();
					return {
						isError: true,
						output: [{
							type: "text",
							text:
								`Telegram sendMessage failed (${res.status}): ${err}`,
						}],
					};
				}

				const data = await res.text();
				return {
					output: [{
						type: "text",
						text: data,
					}],
				};
			} catch (err) {
				return {
					isError: true,
					output: [{
						type: "text",
						text: `Telegram sendMessage request failed: ${
							err instanceof Error ? err.message : String(err)
						}`,
					}],
				};
			}
		},
	};
}