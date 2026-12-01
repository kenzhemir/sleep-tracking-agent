import {
	createExecutionContext,
	waitOnExecutionContext,
} from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { parseAllowedChatIds, timingSafeEqual } from "../src/security";
import { createSendTelegramMessageTool } from "../src/telegram-tool";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

function createMockEnv(askTelegram = vi.fn(async () => {})) {
	const idFromName = vi.fn((name: string) => ({ name }));
	const get = vi.fn(() => ({ askTelegram }));
	const mockEnv = {
		TG_SECRET: "test-secret",
		BOT_TOKEN: "test-bot-token",
		CHAT_IDS: "[12345, -67890]",
		Assistant: { idFromName, get },
	} as unknown as Env;

	return { mockEnv, askTelegram, idFromName, get };
}

describe("security helpers", () => {
	it("compares strings in constant time", () => {
		expect(timingSafeEqual("secret", "secret")).toBe(true);
		expect(timingSafeEqual("secret", "secreX")).toBe(false);
		expect(timingSafeEqual("secret", "short")).toBe(false);
	});

	it("parses valid CHAT_IDS JSON and ignores invalid inputs", () => {
		expect(parseAllowedChatIds("[123, -456]")).toEqual([123, -456]);
		expect(parseAllowedChatIds('["bad", 42, null]')).toEqual([42]);
		expect(parseAllowedChatIds("not-json")).toEqual([]);
		expect(parseAllowedChatIds(undefined)).toEqual([]);
	});
});

describe("Telegram webhook worker", () => {
	it("returns 404 for unknown routes", async () => {
		const { mockEnv } = createMockEnv();
		const request = new IncomingRequest("https://example.com/");
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, mockEnv, ctx);
		await waitOnExecutionContext(ctx);
		expect(response.status).toBe(404);
	});

	it("returns 405 for non-POST requests to /webhooks/telegram", async () => {
		const { mockEnv } = createMockEnv();
		const request = new IncomingRequest(
			"https://example.com/webhooks/telegram",
			{ method: "GET" },
		);
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, mockEnv, ctx);
		await waitOnExecutionContext(ctx);
		expect(response.status).toBe(405);
		expect(response.headers.get("Allow")).toBe("POST");
	});

	it("returns 404 when Telegram secret header is missing or invalid", async () => {
		const { mockEnv } = createMockEnv();
		const request = new IncomingRequest(
			"https://example.com/webhooks/telegram",
			{
				method: "POST",
				headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong-secret" },
				body: JSON.stringify({}),
			},
		);
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, mockEnv, ctx);
		await waitOnExecutionContext(ctx);
		expect(response.status).toBe(404);
	});

	it("returns 400 on malformed JSON body", async () => {
		const { mockEnv } = createMockEnv();
		const request = new IncomingRequest(
			"https://example.com/webhooks/telegram",
			{
				method: "POST",
				headers: { "X-Telegram-Bot-Api-Secret-Token": "test-secret" },
				body: "{invalid json",
			},
		);
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, mockEnv, ctx);
		await waitOnExecutionContext(ctx);
		expect(response.status).toBe(400);
	});

	it("ignores bot messages, non-text messages, and disallowed chats", async () => {
		const { mockEnv, askTelegram } = createMockEnv();

		const payloads = [
			{
				update_id: 1,
				message: {
					text: "hello",
					from: { id: 1, is_bot: true },
					chat: { id: 12345 },
				},
			},
			{
				update_id: 2,
				message: {
					from: { id: 2, is_bot: false },
					chat: { id: 12345 },
				},
			},
			{
				update_id: 3,
				message: {
					text: "unauthorized chat",
					from: { id: 3, is_bot: false },
					chat: { id: 99999 },
				},
			},
		];

		for (const payload of payloads) {
			const request = new IncomingRequest(
				"https://example.com/webhooks/telegram",
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Telegram-Bot-Api-Secret-Token": "test-secret",
					},
					body: JSON.stringify(payload),
				},
			);
			const ctx = createExecutionContext();
			const response = await worker.fetch(request, mockEnv, ctx);
			await waitOnExecutionContext(ctx);
			expect(response.status).toBe(200);
		}

		expect(askTelegram).not.toHaveBeenCalled();
	});

	it("dispatches allowed chat messages to the chat's Durable Object", async () => {
		const { mockEnv, askTelegram, idFromName } = createMockEnv();
		const payload = {
			update_id: 42,
			message: {
				text: "Slept from 23:00 to 07:00",
				from: { id: 7, is_bot: false, first_name: "Alex" },
				chat: { id: 12345 },
			},
		};

		const request = new IncomingRequest(
			"https://example.com/webhooks/telegram",
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Telegram-Bot-Api-Secret-Token": "test-secret",
				},
				body: JSON.stringify(payload),
			},
		);
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, mockEnv, ctx);
		await waitOnExecutionContext(ctx);

		expect(response.status).toBe(200);
		expect(idFromName).toHaveBeenCalledWith("12345");
		expect(askTelegram).toHaveBeenCalledWith(
			12345,
			JSON.stringify(payload.message.from),
			"Slept from 23:00 to 07:00",
			42,
		);
	});
});

describe("sendMessageToTelegram tool", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("rejects chat IDs outside the allowlist", async () => {
		const tool = createSendTelegramMessageTool("bot-token", [12345]);
		const result = await tool.execute(
			{ chatId: 99999, text: "hi" },
			{} as never,
			{} as never,
		);
		expect(result.isError).toBe(true);
	});

	it("rejects empty or oversized messages", async () => {
		const tool = createSendTelegramMessageTool("bot-token", [12345]);
		const emptyResult = await tool.execute(
			{ chatId: 12345, text: "   " },
			{} as never,
			{} as never,
		);
		expect(emptyResult.isError).toBe(true);

		const longResult = await tool.execute(
			{ chatId: 12345, text: "a".repeat(4097) },
			{} as never,
			{} as never,
		);
		expect(longResult.isError).toBe(true);
	});

	it("returns Telegram API errors without throwing", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response("Unauthorized", { status: 401 }),
		);
		const tool = createSendTelegramMessageTool("bot-token", [12345]);
		const result = await tool.execute(
			{ chatId: 12345, text: "Logged!" },
			{} as never,
			{} as never,
		);
		expect(result.isError).toBe(true);
	});

	it("succeeds when Telegram API returns 200", async () => {
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(
				new Response(JSON.stringify({ ok: true }), { status: 200 }),
			);
		const tool = createSendTelegramMessageTool("bot-token", [12345]);
		const result = await tool.execute(
			{ chatId: 12345, text: "Logged 8h sleep." },
			{} as never,
			{} as never,
		);
		expect(result.isError).toBeUndefined();
		expect(fetchSpy).toHaveBeenCalledWith(
			"https://api.telegram.org/botbot-token/sendMessage",
			expect.objectContaining({ method: "POST" }),
		);
	});
});
