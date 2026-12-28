import type { StyleShiftPack } from "../api/pack";

// ============================
// Types
// ============================

export type RepoRef = { owner: string; name: string };

export type UpdateReason = "more-sites" | "starts-code" | "owner-changed" | "new-finding";

export type Finding = {
	rule: string;
	severity: "info" | "warning" | "danger";
	message: string;
	where: "code" | "css" | "data" | "assets";
	line?: number;
	excerpt?: string;
	detail?: string;
};

export type FetchedPack = {
	pack: StyleShiftPack;
	sha256: string;
	ownerId: number;
	repoId: number;
	text: string;
};

export type InstalledPack = {
	id: string;
	repo: string;
	ownerId: number;
	repoId: number;
	sha256: string;
	pack: StyleShiftPack;
	previous?: { pack: StyleShiftPack; sha256: string };
	pending?: { pack: StyleShiftPack; sha256: string; reasons: UpdateReason[] };
	enabled: boolean;
	token: string;
	installedAt: number;
	checkedAt: number;
};
