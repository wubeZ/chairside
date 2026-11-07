<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'value'> & {
		label: string;
		name: string;
		value?: string;
		error?: string;
		hint?: string;
	};

	let { label, name, value = $bindable(''), error, hint, ...rest }: Props = $props();

	const id = $props.id();
	const describedBy = $derived(
		[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
	);
</script>

<div>
	<label for={id} class="block text-sm font-medium text-neutral-800">{label}</label>
	<input
		{...rest}
		{id}
		{name}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class={[
			'mt-1 block min-h-10 w-full rounded-md shadow-sm',
			error
				? 'border-red-700 focus:border-red-700 focus:ring-red-700'
				: 'border-neutral-400 focus:border-accent-700 focus:ring-accent-700'
		]}
	/>
	{#if hint}
		<p id="{id}-hint" class="mt-1 text-sm text-neutral-600">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1 text-sm text-red-800">{error}</p>
	{/if}
</div>
