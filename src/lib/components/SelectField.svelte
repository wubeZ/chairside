<script lang="ts">
	import type { Option } from '#lib/settings-options.ts';

	type Props = {
		label: string;
		name: string;
		options: Option[];
		value?: string;
		error?: string;
		required?: boolean;
	};

	let { label, name, options, value = $bindable(''), error, required }: Props = $props();

	const id = $props.id();
</script>

<div>
	<label for={id} class="block text-sm font-medium text-neutral-800">{label}</label>
	<select
		{id}
		{name}
		{required}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${id}-error` : undefined}
		class="mt-1 block min-h-10 w-full rounded-md border-neutral-400 shadow-sm focus:border-accent-700 focus:ring-accent-700"
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	{#if error}
		<p id="{id}-error" class="mt-1 text-sm text-red-800">{error}</p>
	{/if}
</div>
