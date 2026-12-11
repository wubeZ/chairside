<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'value'> & {
		label: string;
		name: string;
		value?: string;
		error?: string;
		hint?: string;
		/** Extra classes for the input, such as a larger size for one-time codes. */
		inputClass?: string;
	};

	let { label, name, value = $bindable(''), error, hint, inputClass, ...rest }: Props = $props();

	const id = $props.id();
	const describedBy = $derived(
		[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
	);
</script>

<div>
	<label for={id} class="label">{label}</label>
	<input
		{...rest}
		{id}
		{name}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class={['input mt-1.5', inputClass, error && 'input-invalid']}
	/>
	{#if hint}
		<p id="{id}-hint" class="mt-1.5 text-xs text-fg-muted">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1.5 text-sm text-danger">{error}</p>
	{/if}
</div>
