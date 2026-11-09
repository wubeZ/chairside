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
	<label for={id} class="label">{label}</label>
	<select
		{id}
		{name}
		{required}
		{disabled}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class={['input mt-1.5', error && 'input-invalid']}
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	{#if hint}
		<p id="{id}-hint" class="mt-1.5 text-xs text-fg-muted">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1.5 text-sm text-danger">{error}</p>
	{/if}
</div>
