// ============================
// Main logic
// ============================

// Read from the build-time config on each call, so nothing is read at import time.

export function hasStore(): boolean {
	return STYLESHIFT_CONFIG.store !== undefined;
}

export function storeOrigins(): string[] {
	return STYLESHIFT_CONFIG.store?.origins ?? [];
}

export function storeApiUrl(): string {
	return STYLESHIFT_CONFIG.store?.api ?? "";
}

export function storeUrl(): string {
	return STYLESHIFT_CONFIG.store?.url ?? "";
}

export function storeDiscoverUrl(): string {
	return STYLESHIFT_CONFIG.store?.discover ?? "";
}

export function storeSubmitUrl(): string {
	return STYLESHIFT_CONFIG.store?.submit ?? "";
}

export function storePreviewUrl(): string {
	const url = storeUrl();
	return url ? `${url}/preview` : "";
}

export function storeThemeUrl(themeId: string): string {
	return `${storeUrl()}/themes/${encodeURIComponent(themeId)}`;
}
