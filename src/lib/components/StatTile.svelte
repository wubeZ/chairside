<script lang="ts">
	import type { Component } from 'svelte';

	type Props = {
		label: string;
		value: string;
		hint?: string;
		icon?: Component<{ class?: string; 'aria-hidden'?: 'true' }>;
	};

	let { label, value, hint, icon: Icon }: Props = $props();
</script>

<div class="card p-5">
	<dt class="flex items-center justify-between gap-2 text-sm text-fg-muted">
		{label}
		{#if Icon}
			<span
				class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-fg-muted"
			>
				<Icon class="size-4" aria-hidden="true" />
			</span>
		{/if}
	</dt>
	<dd class="mt-3 text-3xl font-semibold tracking-tight text-fg tabular-nums">{value}</dd>
	{#if hint}
		<dd class="mt-1.5 text-xs text-fg-muted">{hint}</dd>
	{/if}
</div>
