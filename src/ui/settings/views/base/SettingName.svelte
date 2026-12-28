<script lang="ts">
	import Description from "./Description.svelte";
	let { text, align = "left" }: { text: string; align?: "left" | "center" | "right" } = $props();
</script>

<Description {text} {align} style="color: var(--styleshift-font-color);" />
