<script lang="ts">
	type Props = { label: string; value: string; hint?: string };

	let { label, value, hint }: Props = $props();
</script>

<div class="rounded-md border border-neutral-200 p-4">
	<dt class="text-sm text-neutral-700">{label}</dt>
	<dd class="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
	{#if hint}
		<dd class="mt-1 text-xs text-neutral-600">{hint}</dd>
	{/if}
</div>
