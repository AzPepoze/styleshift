import type { CreatorProfile, StoreItem, StorePage, StoreSearch, ThemeSource } from "../../api/types";
import { logger } from "#shared/logger";
import {
	hasStore,
	storeApiUrl,
	storeOrigins,
	storePreviewUrl,
	storeSubmitUrl,
	storeThemeUrl,
	storeUrl,
} from "./config";
import { extractListFromResponse, extractPaginationFromResponse, normalizeStoreItem, type Tag } from "./parser";
import { openThemeStore } from "./storeIntegration";

// ============================
// Helpers
// ============================

async function parseResponseError(res: Response): Promise<string> {
	try {
		const data = await res.json();
		if (data && typeof data === "object") {
			const msg = data.message || data.error || data.detail || data.msg;
			if (typeof msg === "string" && msg.trim()) return msg;
		}
	} catch {}
	if (res.statusText) return `Server error (${res.status}): ${res.statusText}`;
	return `Server error (${res.status})`;
}

function resolveStoreOrigin(): string {
	const configured = (storeOrigins()[0] ?? "").trim().replace(/\/$/, "");
	if (configured) return configured;
	try {
		return new URL(storeUrl()).origin;
	} catch {
		return "";
	}
}

function unwrapStoreUser(data: unknown): Record<string, unknown> | null {
	if (!data || typeof data !== "object" || Array.isArray(data)) return null;
	const root = data as Record<string, unknown>;
	if (root.user && typeof root.user === "object" && !Array.isArray(root.user)) {
		return root.user as Record<string, unknown>;
	}
	return root;
}

function isHttpUrl(value: unknown): value is string {
	if (typeof value !== "string" || !value.trim()) return false;
	try {
		const url = new URL(value);
		return url.protocol === "http:" || url.protocol === "https:";
	} catch {
		return false;
	}
}

function parseCreatorProfile(data: unknown, ownerId: string): CreatorProfile | null {
	const user = unwrapStoreUser(data);
	if (!user || user.id !== ownerId) return null;
	const origin = resolveStoreOrigin();
	if (!origin) return null;
	const name = typeof user.name === "string" ? user.name.trim() : "";
	const displayName = typeof user.displayName === "string" ? user.displayName.trim() : "";
	return {
		id: ownerId,
		displayName: name || displayName || `@${ownerId.slice(0, 8)}`,
		avatarUrl: isHttpUrl(user.avatarUrl) ? user.avatarUrl : "",
		profileUrl: `${origin}/profile?userId=${encodeURIComponent(ownerId)}`,
	};
}

// ============================
// Main logic
// ============================

async function searchStoreItems(request: StoreSearch): Promise<StorePage> {
	const tagParam = request.tag ? `&tag=${encodeURIComponent(request.tag)}` : "";
	const url = `${storeApiUrl()}/themes?q=${encodeURIComponent(request.query)}&sort=popular${tagParam}&limit=${request.limit}&offset=${request.offset}`;
	const res = await fetch(url);
	if (!res.ok) throw new Error(await parseResponseError(res));
	const data = await res.json();
	if (data && typeof data === "object" && !Array.isArray(data) && (data.error || data.success === false)) {
		throw new Error((data.message || data.error || "Failed to load store themes") as string);
	}
	const items = extractListFromResponse(data);
	const pagination = extractPaginationFromResponse(data, items.length);
	return { items: items.map((item) => normalizeStoreItem(item)), total: pagination.total };
}

async function fetchStoreTags(): Promise<Tag[]> {
	const res = await fetch(`${storeApiUrl()}/tags`);
	if (!res.ok) return [];
	return res.json();
}

async function fetchStoreItem(id: string): Promise<StoreItem | null> {
	try {
		const res = await fetch(`${storeApiUrl()}/themes/${encodeURIComponent(id)}`);
		if (!res.ok) return null;
		const data = await res.json();
		if (!data?.settings) return null;
		return normalizeStoreItem(data, id);
	} catch (error) {
		logger.error("themeStore", `Failed to fetch store item ${id}`, error);
		return null;
	}
}

async function fetchStoreCreator(ownerId: string): Promise<CreatorProfile | null> {
	const res = await fetch(`${storeApiUrl()}/users/profile?userId=${encodeURIComponent(ownerId)}`);
	if (!res.ok) return null;
	return parseCreatorProfile(await res.json(), ownerId);
}

async function reportStoreDownload(id: string): Promise<void> {
	try {
		await fetch(`${storeApiUrl()}/themes/${encodeURIComponent(id)}/download`, { method: "POST" });
	} catch (error) {
		logger.error("themeStore", `Failed to record download for ${id}`, error);
	}
}

function openStoreSubmitPage(): void {
	const url = storeSubmitUrl();
	if (!url) return;
	window.open(url, "_blank", "noopener");
}

/** The theme source built from the build-time store config. Null when the project has no store. */
export function createDefaultThemeSource(): ThemeSource | null {
	if (!hasStore()) return null;
	return {
		origins: storeOrigins(),
		search: searchStoreItems,
		fetchTags: fetchStoreTags,
		fetchItem: fetchStoreItem,
		fetchCreator: fetchStoreCreator,
		themeUrl: storeThemeUrl,
		previewUrl: (id: string) => `${storePreviewUrl()}?id=${encodeURIComponent(id)}`,
		previewPageUrl: storePreviewUrl,
		reportDownload: reportStoreDownload,
		openStore: openThemeStore,
		openSubmit: openStoreSubmitPage,
	};
}
