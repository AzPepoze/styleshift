<script lang="ts">
	import SidebarNavItem from "../../settings/views/base/SidebarNavItem.svelte";
	import SidebarHeader from "../../settings/views/base/SidebarHeader.svelte";
	import CodeBlock from "../../shared/views/CodeBlock.svelte";
	import ResizeBar from "../../shared/views/ResizeBar.svelte";
	import SidebarScrollLayout from "../../shared/views/SidebarScrollLayout.svelte";
	import SettingRenderer from "../../settings/views/setting/SettingRenderer.svelte";
	import { kindSummaryFor, type ApiKindGroup } from "../apiReferenceData";
	import type { SidebarResize } from "../sidebarResize.svelte.ts";
	import { openKindJson } from "../playground.svelte.ts";
	import DocEntry from "./DocEntry.svelte";
	import DocsRail from "./DocsRail.svelte";

	let { groups, resize }: { groups: ApiKindGroup<any>[]; resize: SidebarResize } = $props();

	let activeEntry = $state("");
	let contentEl: HTMLElement | null = $state(null);
</script>

<div class="docs-view">
	<SidebarScrollLayout
		attribute="data-docs-entry"
		bind:activeValue={activeEntry}
		bind:contentEl
		sidebarWidth={resize.width}
		indicator
	>
		{#snippet resizer()}
			<ResizeBar onResizeStart={resize.handleResizeStart} onResizeKeys={resize.handleResizeKeys} />
		{/snippet}

		{#snippet sidebar({ scrollTo, activeValue })}
			{#each groups as group (group.category)}
				<SidebarHeader label={group.category} />
				{#each group.kinds as kind (String(kind.type))}
					<SidebarNavItem
						category={String(kind.type)}
						selected={activeValue === `kind:${String(kind.type)}`}
						onSelect={() => scrollTo(`kind:${String(kind.type)}`)}
						flat
					/>
				{/each}
			{/each}
		{/snippet}

		{#each groups as group (group.category)}
			{#each group.kinds as kind (String(kind.type))}
				{@const kindType = String(kind.type)}
				{@const kindJson = JSON.stringify(kind, null, 2)}
				{@const summary = kindSummaryFor(kindType)}
				<DocEntry anchor={`kind:${kindType}`} title={kindType} tag={group.category}>
					{#if summary}
						<p class="doc-summary">{summary}</p>
					{/if}

					<h3 class="doc-sub">Preview</h3>
					<div class="doc-preview">
						<SettingRenderer setting={kind} />
					</div>

					<h3 class="doc-sub">Schema</h3>
					<CodeBlock code={kindJson} language="json" tryLabel="Try this schema" onTry={() => openKindJson(kindJson)} />
				</DocEntry>
			{/each}
		{/each}
	</SidebarScrollLayout>
	<DocsRail container={contentEl} {activeEntry} />
</div>

<style lang="scss">
	.docs-view {
		position: relative;
		height: 100%;
	}
</style>
