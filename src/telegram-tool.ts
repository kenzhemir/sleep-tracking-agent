import { ToolRegistration } from "@earendil-works/pi-durable";

/**
 * This tool was generated with assistance from Gemini 4 Hydrogen.
 * @param botToken 
 * @returns 
 */
export function createSendTelegramMessageTool(
	botToken: string,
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
			const res = await fetch(
				`https://api.telegram.org/bot${botToken}/sendMessage`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ chat_id: chatId, text }),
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
		},
	};
}