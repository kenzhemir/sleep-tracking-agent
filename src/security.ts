export function timingSafeEqual(a: string, b: string): boolean {
	const encoder = new TextEncoder();
	const aBytes = encoder.encode(a);
	const bBytes = encoder.encode(b);
	if (aBytes.byteLength !== bBytes.byteLength) {
		return false;
	}
	return crypto.subtle.timingSafeEqual(aBytes, bBytes);
}

export function parseAllowedChatIds(raw?: string): number[] {
	if (!raw) {
		return [];
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}
		return parsed.filter(
			(id): id is number => typeof id === "number" && Number.isFinite(id),
		);
	} catch {
		return [];
	}
}
