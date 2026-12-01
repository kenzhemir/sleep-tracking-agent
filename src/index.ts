import { Workspace } from "@cloudflare/computer";
import { createPiTools } from "@cloudflare/computer/tools/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import {
	createRegistry,
	Harness,
	ToolRegistration,
} from "@earendil-works/pi-durable";
import { PiHarness, skills } from "agents/harness/pi";
import { Lifecycle } from "agents/lifecycle";
import { createAI } from "agents/models/pi-ai";
import { DurableObject } from "cloudflare:workers";
import { parseAllowedChatIds } from "./security";
import { sleepTracking } from "./sleep-tracking-skill";
import { routeTelegramWebhooksRequest } from "./telegram-routes";
import { createSendTelegramMessageTool } from "./telegram-tool";

const UPDATE_DEDUP_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class Assistant extends DurableObject<Env> {
	readonly ai = createAI({ binding: this.env.AI });
	readonly registry = createRegistry();

	readonly workspace = new Workspace({ storage: this.ctx.storage });
	readonly harness = new PiHarness({
		harness: async ({ storage, context, onWake }) => {
			const { tools, execute } = createPiTools({
				workspace: this.workspace,
			});

			const pitools: ToolRegistration[] = tools.map((tool) => ({
				...tool,
				async execute(args, api, ctx) {
					const { content, isError } = await execute(
						{
							id: api.callId,
							name: tool.name,
							arguments: args,
						},
						{ abortSignal: ctx.abortSignal },
					);
					return { output: content, isError };
				},
			}));

			this.registry.install({
				name: "workspace",
				tools: pitools,
			});
			this.registry.install({
				name: "telegram",
				tools: [
					createSendTelegramMessageTool(
						this.env.BOT_TOKEN,
						parseAllowedChatIds(this.env.CHAT_IDS),
					),
				],
			});
			this.registry.install(await skills([sleepTracking]));

			const models = createModels();
			models.setProvider(this.ai.provider);
			return Harness.open(
				storage,
				{ models, registry: this.registry, onWake },
				context,
			);
		},
		defaults: { model: this.ai("@cf/ibm-granite/granite-4.0-h-micro") },
	});

	private markUpdateProcessed(updateId?: number): boolean {
		if (updateId === undefined) {
			return true;
		}
		this.ctx.storage.sql.exec(`
			CREATE TABLE IF NOT EXISTS processed_telegram_updates (
				update_id INTEGER PRIMARY KEY,
				processed_at INTEGER NOT NULL
			)
		`);
		const now = Date.now();
		const result = this.ctx.storage.sql.exec(
			`INSERT OR IGNORE INTO processed_telegram_updates (update_id, processed_at) VALUES (?, ?)`,
			updateId,
			now,
		);
		if (result.rowsWritten === 0) {
			return false;
		}
		this.ctx.storage.sql.exec(
			`DELETE FROM processed_telegram_updates WHERE processed_at < ?`,
			now - UPDATE_DEDUP_TTL_MS,
		);
		return true;
	}

	async askTelegram(
		chatId: number,
		from: string,
		message: string,
		updateId?: number,
	): Promise<void> {
		if (!this.markUpdateProcessed(updateId)) {
			return;
		}
		await this.harness.prompt(
			`Message from Telegram chat ${chatId}: [${message}]. From: ${from}. If you wish to respond, please use the sendMessageToTelegram tool. Not all messages require a response, so if you don't have anything to say, you can ignore this message.`,
		);
	}

	readonly lifecycle = Lifecycle.install(this).use(this.harness);
}

export default {
	async fetch(
		request: Request,
		env: Env,
		ctx: ExecutionContext,
	): Promise<Response> {
		return (
			(await routeTelegramWebhooksRequest(request, env, ctx)) ??
				new Response("Not found", { status: 404 })
		);
	},
} satisfies ExportedHandler<Env>;
