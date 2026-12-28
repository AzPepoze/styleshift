<script lang="ts">
	import { getPlatform } from "#platform/platform";
	import Icon from "../../settings/views/base/Icon.svelte";
	import BasicSlider from "../../settings/views/base/BasicSlider.svelte";
	import Button from "../../settings/views/controls/Button.svelte";
	import Search from "../../settings/views/base/Search.svelte";
	import CapsuleTabs from "../../window/views/CapsuleTabs.svelte";
	import WindowFooter from "../../window/views/WindowFooter.svelte";
	import { onMount } from "svelte";
	import { fade, fly } from "svelte/transition";
	import GroupedTagDropdown from "./GroupedTagDropdown.svelte";
	import ThemeCard from "./ThemeCard.svelte";
	import { ThemeManagerController } from "../ThemeManagerController.svelte.ts";
	import { getSwatchPreview, themeTabs, type PreviewTheme } from "../themeModel";

	let {
		closeWindow,
		initialTab = "installed",
		onRegisterSetTab,
	}: {
		closeWindow?: () => void;
		initialTab?: "installed" | "store";
		onRegisterSetTab?: (setTabFn: (tab: "installed" | "store") => void) => void;
	} = $props();

	const controller = new ThemeManagerController({ closeWindow: () => closeWindow?.() });

	let currentView = $state<"installed" | "store">((() => initialTab)());
	let searchQuery = $state("");
	let cardMinWidth = $state(240);
	let pageInput = $state(1);

	let filteredSaves = $derived.by(() => {
		if (!searchQuery) return controller.saves;
		const query = searchQuery.toLowerCase();
		return controller.saves.filter((save) => save.name.toLowerCase().includes(query));
	});

	const currentViewIsEmpty = $derived(
		currentView === "installed" ? filteredSaves.length === 0 : controller.storeItems.length === 0,
	);

	const tabOptions = themeTabs(controller.hasStore);

	function previewOf(theme: PreviewTheme) {
		return getSwatchPreview(theme.currentSettings ?? {});
	}

	function previewThemeOf(save: { id: string; name: string; settings: any; items?: any }): PreviewTheme {
		return { themeId: save.id, themeName: save.name, currentSettings: save.settings, addOnItems: save.items };
	}

	$effect(() => {
		if (currentView === "store") {
			controller.fetchTags();
			const timer = setTimeout(() => controller.goToPage(1, searchQuery), 300);
			return () => clearTimeout(timer);
		}
	});

	function handleJumpPage() {
		let page = Math.floor(Number(pageInput));
		if (isNaN(page) || page < 1) page = 1;
		if (page > controller.totalPages) page = controller.totalPages;
		pageInput = page;
		if (page !== controller.currentPage) {
			controller.goToPage(page, searchQuery);
		}
	}

	async function prevPage() {
		await controller.prevPage(searchQuery);
		pageInput = controller.currentPage;
	}

	async function nextPage() {
		await controller.nextPage(searchQuery);
		pageInput = controller.currentPage;
	}

	onMount(() => {
		onRegisterSetTab?.((tab) => {
			currentView = tab;
		});
		void controller.start();
		return getPlatform().storage.onChanged(() => controller.refresh());
	});
</script>

{#snippet emptyState(icon, text, sub)}
	<div class="empty-state">
		<div class="empty-icon"><Icon name={icon} size={48} /></div>
		<p>{text}</p>
		<p class="sub">{sub}</p>
	</div>
{/snippet}

<div class="styleshift-theme-manager">
	<div class="manager-topbar">
		{#if controller.hasStore}
			<CapsuleTabs options={tabOptions} bind:activeId={currentView} />
		{/if}
		<div class="search-box">
			<Search
				bind:value={searchQuery}
				placeholder="Search {currentView === 'installed' || !controller.hasStore ? 'themes' : 'store themes'}..."
			/>
		</div>
		{#if currentView === "store" && controller.hasStore}
			<div class="tag-filter-wrapper" transition:fade={{ duration: 150 }}>
				<GroupedTagDropdown
					selectedTag={controller.selectedTag}
					groupedTags={controller.groupedTags}
					onSelect={(tag) => controller.setSelectedTag(tag, searchQuery)}
				/>
			</div>
		{/if}
	</div>

	<div class="theme-grid" style={`--styleshift-theme-card-min-width: ${cardMinWidth}px`}>
		{#key currentView}
			<div
				class="view-container"
				class:is-empty={currentViewIsEmpty}
				in:fly={{ y: 20, duration: 400, delay: 200 }}
				out:fade={{ duration: 200 }}
			>
				{#if currentView === "installed" || !controller.hasStore}
					{#each filteredSaves as save, i (save.id)}
						<ThemeCard
							name={save.name}
							preview={previewOf(previewThemeOf(save))}
							previewTheme={previewThemeOf(save)}
							previewImage={save.previewImage}
							isPreset={save.source === "preset"}
							isActive={controller.activeSaveId === save.id}
							isChanged={controller.hasChanges && controller.activeSaveId === save.id}
							isLoading={controller.busySaveId === save.id}
							animationDelay={i * 50}
							onLoad={() => controller.load(save)}
							onLivePreview={() => controller.previewSave(save)}
							onRename={() => controller.rename(save)}
							onDuplicate={() => controller.duplicate(save)}
							onUpdate={() => controller.update(save)}
							onSaveAsNew={() => controller.saveAsNew()}
							onExport={() => controller.exportSave(save)}
							onDelete={() => controller.remove(save)}
						/>
					{/each}
					{#if controller.saves.length === 0}
						{@render emptyState("palette", "Your collection is empty.", "Save your current look to see it here!")}
					{:else if filteredSaves.length === 0}
						{@render emptyState("search_off", "No themes found.", "Try a different search query.")}
					{/if}
				{:else}
					{#each controller.storeItems as item, i (item.id)}
						<ThemeCard
							name={item.name}
							preview={previewOf(
								previewThemeOf({ id: item.id, name: item.name, settings: item.settings, items: item.items }),
							)}
							previewTheme={previewThemeOf({
								id: item.id,
								name: item.name,
								settings: item.settings,
								items: item.items,
							})}
							previewImage={item.previewImage}
							images={item.images}
							downloads={item.downloads}
							rating={item.rating}
							creator={item.ownerId ? controller.creatorProfiles[item.ownerId] : undefined}
							isActive={false}
							isStoreItem={true}
							isInstalled={controller.installedStoreIds.has(item.id)}
							isLoading={controller.busySaveId === item.id}
							animationDelay={i * 50}
							onInstallAndLoad={() => controller.installAndLoad(item)}
							onLivePreview={() => controller.previewStoreItem(item)}
							onSave={() => controller.saveStoreItem(item)}
						/>
					{/each}

					{#if controller.isLoadingStore}
						<div class="store-loading" transition:fade={{ duration: 300 }}>
							<div class="spinner"></div>
							<p>Fetching themes from store...</p>
						</div>
					{:else if controller.storeError}
						{@render emptyState("cloud_off", "Could not load store themes.", controller.storeError)}
					{:else if controller.storeItems.length === 0}
						{@render emptyState("search_off", "No themes found.", "Try adjusting your search query or filters.")}
					{/if}
				{/if}
			</div>
		{/key}
	</div>

	<WindowFooter>
		{#snippet start()}
			{#if controller.hasStore}
				<Button
					size="footer"
					variant="subtle"
					setting={{
						type: "button",
						name: "Store",
						icon: "storefront",
						color: "var(--styleshift-theme-info)",
						clickFunction: () => controller.openStore(),
					}}
				/>
			{/if}
			<Button
				size="footer"
				variant="subtle"
				setting={{
					type: "button",
					name: "Save current look",
					icon: "save",
					color: "var(--styleshift-theme-0)",
					clickFunction: () => controller.saveAsNew(),
				}}
			/>
			<Button
				size="footer"
				variant="subtle"
				setting={{
					type: "button",
					name: "Import save",
					icon: "publish",
					color: "var(--styleshift-theme-success)",
					clickFunction: () => controller.importSave(),
				}}
			/>
			{#if controller.hasStore}
				<Button
					size="footer"
					variant="subtle"
					setting={{
						type: "button",
						name: "Share",
						icon: "ios_share",
						color: "var(--styleshift-theme-0-light)",
						clickFunction: () => controller.submitTheme(),
					}}
				/>
			{/if}
		{/snippet}

		{#snippet end()}
			{#if currentView === "store" && controller.storeTotal > 0}
				<div class="page-nav" transition:fade={{ duration: 150 }}>
					<button
						class="page-nav-btn"
						disabled={controller.currentPage <= 1 || controller.isLoadingStore}
						onclick={prevPage}
						title="Previous Page"
					>
						<Icon name="chevron_left" size={18} />
					</button>

					<div class="page-input-wrapper">
						<span class="label">Page</span>
						<input
							type="number"
							class="page-number-input"
							min="1"
							max={controller.totalPages}
							disabled={controller.isLoadingStore}
							bind:value={pageInput}
							onkeydown={(e) => e.key === "Enter" && handleJumpPage()}
							onblur={handleJumpPage}
						/>
						<span class="total-pages">/ {controller.totalPages}</span>
					</div>

					<button
						class="page-nav-btn"
						disabled={controller.currentPage >= controller.totalPages || controller.isLoadingStore}
						onclick={nextPage}
						title="Next Page"
					>
						<Icon name="chevron_right" size={18} />
					</button>
				</div>
			{/if}

			<label class="card-size-control" title="Adjust theme card size">
				<span>Card size</span>
				<BasicSlider class="card-size-slider" min={180} max={360} step={10} bind:value={cardMinWidth} />
				<span class="card-size-value">{cardMinWidth}px</span>
			</label>
			<Button
				size="footer"
				variant="primary"
				setting={{
					type: "button",
					name: "Close",
					color: "var(--styleshift-theme-0)",
					clickFunction: () => controller.handleClose(),
				}}
			/>
		{/snippet}
	</WindowFooter>
</div>

<style lang="scss">
	.styleshift-theme-manager {
		display: flex;
		flex-direction: column;
		container-type: inline-size;
		width: 100%;
		height: 100%;
		min-height: 0;
		position: relative;
		overflow: hidden;
	}

	.manager-topbar {
		display: flex;
		align-items: center;
		margin-bottom: 25px;
		padding: 0 5px;
		gap: 15px;

		.search-box {
			flex: 1;
			min-width: 200px;
		}

		.tag-filter-wrapper {
			display: flex;
			align-items: center;
		}
	}

	.view-container {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(var(--styleshift-theme-card-min-width), 1fr));
		gap: 20px;
		width: 100%;
	}

	.theme-grid {
		/* Room for the card actions that open under the last row. */
		padding-bottom: 96px;
		overflow-y: auto;
		padding-right: 5px;
		flex: 1;
		min-height: 0;
		position: relative;

		&::-webkit-scrollbar {
			width: 6px;
		}
		&::-webkit-scrollbar-thumb {
			background: var(--styleshift-fg-opacity-10);
			border-radius: 10px;
		}
	}

	.view-container.is-empty {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.store-loading {
		grid-column: 1 / -1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 60px 0;
		color: var(--styleshift-font-color-dim);
		gap: 15px;

		.spinner {
			width: 40px;
			height: 40px;
			border: 3px solid var(--styleshift-fg-opacity-10);
			border-top-color: var(--styleshift-theme-0);
			border-radius: 50%;
			animation: spin 1s linear infinite;
		}
		p {
			font-size: 14px;
			font-weight: 500;
		}
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.empty-state {
		grid-column: 1 / -1;
		padding: 40px 20px;
		text-align: center;
		color: var(--styleshift-fg-opacity-40);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;

		.empty-icon {
			margin-bottom: 10px;
		}
		p {
			margin: 5px 0;
			font-size: 18px;
			font-weight: 500;
		}
		.sub {
			font-size: 14px;
			opacity: 0.7;
		}
	}

	.card-size-control {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		color: var(--styleshift-font-color-dim);
		font-size: 12px;
		white-space: nowrap;

		:global(.card-size-slider) {
			width: 100px;
			margin: 0;
		}

		.card-size-value {
			min-width: 38px;
			color: var(--styleshift-font-color);
			font-variant-numeric: tabular-nums;
		}
	}

	.page-nav {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.page-nav-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border-radius: 8px;
		background: var(--styleshift-fg-opacity-05);
		border: 1px solid var(--styleshift-fg-opacity-10);
		color: var(--styleshift-font-color);
		cursor: pointer;
		transition: all 160ms ease;

		&:hover:not(:disabled) {
			background: var(--styleshift-fg-opacity-15);
			border-color: var(--styleshift-theme-0);
			color: var(--styleshift-theme-0);
			transform: translateY(-1px);
		}

		&:disabled {
			opacity: 0.35;
			cursor: not-allowed;
		}
	}

	.page-input-wrapper {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13.5px;
		font-weight: 500;
		color: var(--styleshift-font-color-dim);

		.label {
			font-size: 13px;
		}

		.page-number-input {
			width: 48px;
			height: 30px;
			text-align: center;
			font-size: 13.5px;
			font-weight: 600;
			color: var(--styleshift-font-color);
			background: var(--styleshift-fg-opacity-05);
			border: 1px solid var(--styleshift-fg-opacity-15);
			border-radius: 8px;
			outline: none;
			transition: all 160ms ease;
			appearance: none;
			-moz-appearance: textfield;

			&::-webkit-outer-spin-button,
			&::-webkit-inner-spin-button {
				-webkit-appearance: none;
				margin: 0;
			}

			&:focus {
				border-color: var(--styleshift-theme-0);
				background: var(--styleshift-fg-opacity-10);
				box-shadow: 0 0 0 2px rgba(162, 96, 215, 0.2);
			}

			&:disabled {
				opacity: 0.5;
			}
		}

		.total-pages {
			font-weight: 600;
			color: var(--styleshift-font-color);
		}
	}
</style>
