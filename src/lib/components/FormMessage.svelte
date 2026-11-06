<script lang="ts">
	type Props = { kind: 'error' | 'success'; message?: string };

	let { kind, message }: Props = $props();
</script>

<!-- Live regions stay mounted so screen readers announce the message when it appears. -->
<div role={kind === 'error' ? 'alert' : 'status'}>
	{#if message}
		<p
			class={[
				'rounded-md border px-3 py-2 text-sm',
				kind === 'error'
					? 'border-red-300 bg-red-50 text-red-900'
					: 'border-accent-500 bg-accent-50 text-accent-800'
			]}
		>
			{message}
		</p>
	{/if}
</div>
