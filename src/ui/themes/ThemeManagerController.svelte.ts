import { logger } from "#shared/logger";
import { SvelteSet } from "svelte/reactivity";
import { chooseSelection, enterPrompt } from "#runtime/helpers/dialogs";
import { createError, createNotification } from "#runtime/helpers/notifications";
import { installStoreItem } from "#runtime/theme/manager";
import {
	createSave,
	deleteSave,
	duplicateSave,
	exportSave,
	beginSavePreview,
	getActiveSaveId,
	hasUnsavedLook,
	hasUnsavedChanges,
	importSave,
	listAllSaves,
	loadSave,
	renameSave,
	updateSave,
	type Save,
} from "#runtime/theme/saves";
import { SAVE_FILE_EXTENSION, SaveFileError } from "#runtime/theme/saveFile";
import { getThemeSource } from "#runtime/theme/themeSource";
import type { CreatorProfile, StoreItem } from "#api/types";
import type { Category, SettingValue } from "#runtime/settings/types/styleshiftTypes";
import { removeScriptFields } from "#runtime/theme/scriptFields";
import { mount, unmount } from "svelte";
import LivePreviewBar from "./views/LivePreviewBar.svelte";
import { removedScriptsMessage } from "./themeModel";
import { groupTagsByCategory, type Tag } from "#runtime/theme/parser";
import { showUserConfirmation, updateAllUiComponents } from "#ui/window/windowFactory";

// ============================
// Config
// ============================

const STORE_PAGE_SIZE = 24;
const UNSAVED_CHOICES = { saveAsNew: "Save as new", discard: "Discard", cancel: "Cancel" };

// ============================
// Helpers
// ============================

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function pickSaveFile(): Promise<File | null> {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = `${SAVE_FILE_EXTENSION},application/json`;
		input.onchange = () => resolve(input.files?.[0] ?? null);
		input.oncancel = () => resolve(null);
		input.click();
	});
}

// ============================
// Main logic
// ============================

export class ThemeManagerController {
	saves = $state<Save[]>([]);
	activeSaveId = $state<string | null>(null);
	hasChanges = $state(false);
	busySaveId = $state<string | null>(null);

	storeItems = $state<StoreItem[]>([]);
	storeTotal = $state(0);
	storeOffset = $state(0);
	storeError = $state<string | null>(null);
	isLoadingStore = $state(true);
	availableTags = $state<Tag[]>([]);
	selectedTag = $state("");
	creatorProfiles = $state<Record<string, CreatorProfile>>({});

	private readonly source = getThemeSource();
	private closeWindow?: () => void;

	readonly hasStore = this.source !== null;
	groupedTags = $derived(groupTagsByCategory(this.availableTags));
	installedStoreIds = $derived(new SvelteSet(this.saves.map((save) => save.storeId).filter(Boolean)));
	currentPage = $derived(Math.floor(this.storeOffset / STORE_PAGE_SIZE) + 1);
	totalPages = $derived(Math.max(1, Math.ceil(this.storeTotal / STORE_PAGE_SIZE)));

	constructor(options: { closeWindow?: () => void }) {
		this.closeWindow = options.closeWindow;
	}

	async refresh() {
		this.saves = await listAllSaves();
		this.activeSaveId = await getActiveSaveId();
		this.hasChanges = await hasUnsavedChanges();
	}

	async start() {
		await this.refresh();
		if (this.hasStore) void this.fetchTags();
	}

	// ----- Saves -----

	/** Asks what to do with unsaved changes. Returns false when the user cancels. */
	private async resolveUnsavedChanges(): Promise<boolean> {
		if (!(await hasUnsavedLook())) return true;
		const choice = await chooseSelection({
			title: "Unsaved changes",
			message: "The current look has changes that are not in a save.",
			buttons: [
				{ label: UNSAVED_CHOICES.saveAsNew, color: "var(--styleshift-theme-0)" },
				{ label: UNSAVED_CHOICES.discard, color: "var(--styleshift-theme-error)" },
				{ label: UNSAVED_CHOICES.cancel, color: "var(--styleshift-fg-opacity-20)" },
			],
			vertical: true,
		});
		if (choice === UNSAVED_CHOICES.saveAsNew) return this.saveCurrentLookAsNew();
		return choice === UNSAVED_CHOICES.discard;
	}

	/** Asks for a name and saves the current look under it. Returns false when the user cancels. */
	private async saveCurrentLookAsNew(): Promise<boolean> {
		const name = await enterPrompt({ title: "Save as new", placeholder: "Enter save name..." });
		if (!name?.trim()) return false;
		await createSave(name);
		return true;
	}

	private async run(action: () => Promise<void>) {
		try {
			await action();
		} catch (error) {
			if (error instanceof SaveFileError) logger.warn("themeManager", "Save file refused", error);
			else logger.error("themeManager", "Save action failed", error);
			createError(errorMessage(error));
		}
		await this.refresh();
	}

	async saveCurrentLook() {
		await this.run(async () => {
			await this.saveCurrentLookAsNew();
		});
	}

	async load(save: Save) {
		if (!(await this.resolveUnsavedChanges())) return;
		this.busySaveId = save.id;
		await this.run(async () => {
			await loadSave(save.id);
			createNotification({ icon: "palette", title: "Save Loaded", content: `"${save.name}" is applied.` });
		});
		this.busySaveId = null;
		await updateAllUiComponents();
	}

	async rename(save: Save) {
		const name = await enterPrompt({ title: "Rename save", value: save.name });
		if (!name?.trim()) return;
		await this.run(() => renameSave(save.id, name));
	}

	async duplicate(save: Save) {
		await this.run(async () => {
			const copy = await duplicateSave(save.id);
			createNotification({ icon: "content_copy", title: "Save Duplicated", content: `"${copy.name}" created.` });
		});
	}

	async update(save: Save) {
		const confirmed = await showUserConfirmation(`Overwrite "${save.name}" with the current look?`, "Update save");
		if (!confirmed) return;
		await this.run(() => updateSave(save.id));
	}

	async saveAsNew() {
		await this.run(async () => {
			await this.saveCurrentLookAsNew();
		});
	}

	async remove(save: Save) {
		const confirmed = await showUserConfirmation(`Delete "${save.name}"?`, "Delete save");
		if (!confirmed) return;
		await this.run(() => deleteSave(save.id));
	}

	async exportSave(save: Save) {
		await this.run(async () => {
			const result = await exportSave(save.id);
			createNotification({
				icon: "ios_share",
				title: "Save Exported",
				content: this.removedMessage(result.fileName, result.removedScriptFields),
			});
		});
	}

	async importSave() {
		const file = await pickSaveFile();
		if (!file) return;
		await this.run(async () => {
			const result = await importSave(file);
			createNotification({
				icon: "publish",
				title: "Save Imported",
				content: this.removedMessage(result.save.name, result.removedScriptFields),
			});
		});
	}

	private removedMessage(name: string, removed: number): string {
		return removedScriptsMessage(name, removed);
	}

	// ----- Live preview -----

	/** Shows a look on the page with a bar: Apply loads it (asks about unsaved looks), Cancel puts the page back. */
	async startPreview(
		look: { name: string; settings: Record<string, SettingValue>; items?: Category[] },
		apply: () => Promise<void>,
	) {
		const restore = await beginSavePreview(look);
		this.closeWindow?.();
		const mountPoint = document.createElement("div");
		mountPoint.className = "styleshift-live-preview-bar-mount";
		document.body.appendChild(mountPoint);
		const instance = mount(LivePreviewBar, {
			target: mountPoint,
			props: {
				themeName: look.name,
				onCancel: async () => {
					await this.endPreview(instance, mountPoint);
					await restore();
					const { showThemeManager } = await import("./themeManagerService");
					await showThemeManager();
					await updateAllUiComponents();
				},
				onApply: async () => {
					await this.endPreview(instance, mountPoint);
					await restore();
					await apply();
				},
			},
		});
	}

	private async endPreview(instance: object, mountPoint: HTMLElement) {
		await unmount(instance, { outro: true });
		mountPoint.remove();
	}

	previewSave(save: Save) {
		return this.startPreview({ name: save.name, settings: save.settings, items: save.items }, () => this.load(save));
	}

	previewStoreItem(item: StoreItem) {
		const items = removeScriptFields(item.items ?? []).value;
		return this.startPreview({ name: item.name, settings: item.settings, items }, () => this.installAndLoad(item));
	}

	// ----- Store -----

	async fetchTags() {
		if (!this.source || this.availableTags.length > 0) return;
		try {
			this.availableTags = await this.source.fetchTags();
		} catch (error) {
			logger.error("store", "Failed to fetch store tags", error);
		}
	}

	async setSelectedTag(tag: string, query = "") {
		this.selectedTag = tag;
		await this.goToPage(1, query);
	}

	async goToPage(page: number, query = "") {
		if (!this.source) return;
		const targetPage = Math.min(Math.max(1, page), this.totalPages);
		this.isLoadingStore = true;
		this.storeError = null;
		this.storeOffset = (targetPage - 1) * STORE_PAGE_SIZE;
		try {
			const result = await this.source.search({
				query,
				tag: this.selectedTag,
				offset: this.storeOffset,
				limit: STORE_PAGE_SIZE,
			});
			this.storeItems = result.items;
			this.storeTotal = result.total;
			void this.loadCreatorProfiles(result.items);
		} catch (error) {
			logger.error("store", "Store fetch failed", error);
			this.storeError = errorMessage(error) || "Check your connection and try again.";
		} finally {
			this.isLoadingStore = false;
		}
	}

	async nextPage(query = "") {
		if (this.currentPage < this.totalPages) await this.goToPage(this.currentPage + 1, query);
	}

	async prevPage(query = "") {
		if (this.currentPage > 1) await this.goToPage(this.currentPage - 1, query);
	}

	private async loadCreatorProfiles(items: StoreItem[]) {
		if (!this.source) return;
		const source = this.source;
		const ownerIds = [...new SvelteSet(items.map((item) => item.ownerId).filter((id): id is string => Boolean(id)))];
		for (const ownerId of ownerIds) {
			if (this.creatorProfiles[ownerId]) continue;
			const profile = await source.fetchCreator(ownerId).catch(() => null);
			if (profile) this.creatorProfiles[ownerId] = profile;
		}
	}

	/** Stores a store item as a save, without loading it. */
	async saveStoreItem(item: StoreItem) {
		await this.run(async () => {
			const result = await installStoreItem(item.id);
			if (result) {
				createNotification({
					icon: "save",
					title: "Save Added",
					content: this.removedMessage(result.save.name, result.removedScriptFields),
				});
			}
		});
	}

	/** Stores a store item as a save and loads it. */
	async installAndLoad(item: StoreItem) {
		if (!(await this.resolveUnsavedChanges())) return;
		await this.run(async () => {
			const result = await installStoreItem(item.id);
			if (result) {
				createNotification({
					icon: "download_done",
					title: "Save Installed",
					content: this.removedMessage(result.save.name, result.removedScriptFields),
				});
				await loadSave(result.save.id);
			}
		});
	}

	openStore() {
		this.source?.openStore();
	}

	submitTheme() {
		this.source?.openSubmit?.();
	}

	// ----- Window -----

	async handleClose() {
		this.closeWindow?.();
	}
}
