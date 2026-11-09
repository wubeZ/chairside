<script lang="ts">
	import { CircleAlert, CircleCheck } from '@lucide/svelte';

	type Props = { kind: 'error' | 'success'; message?: string };

	let { kind, message }: Props = $props();
</script>

<!-- Live regions stay mounted so screen readers announce the message when it appears. -->
<!-- When empty it takes no space in a stacked layout, but stays mounted. -->
<div role={kind === 'error' ? 'alert' : 'status'} class="empty:m-0!">
	{#if message}
		<p
			class={[
				'flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm',
				kind === 'error' ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'
			]}
		>
			{#if kind === 'error'}
				<CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			{:else}
				<CircleCheck class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
			{/if}
			<span>{message}</span>
		</p>
	{/if}
</div>
