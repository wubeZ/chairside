<script lang="ts">
	import type { Option } from '#lib/settings-options.ts';

	type Props = {
		label: string;
		name: string;
		options: Option[];
		value?: string;
		error?: string;
		required?: boolean;
		disabled?: boolean;
		hint?: string;
	};

	let {
		label,
		name,
		options,
		value = $bindable(''),
		error,
		required,
		disabled,
		hint
	}: Props = $props();

	const id = $props.id();
	const describedBy = $derived(
		[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
	);
</script>

<div>
	<label for={id} class="block text-sm font-medium text-neutral-800">{label}</label>
	<select
		{id}
		{name}
		{required}
		{disabled}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class="mt-1 block min-h-10 w-full rounded-md border-neutral-400 shadow-sm focus:border-accent-700 focus:ring-accent-700 disabled:bg-neutral-100"
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	{#if hint}
		<p id="{id}-hint" class="mt-1 text-sm text-neutral-600">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1 text-sm text-red-800">{error}</p>
	{/if}
</div>
