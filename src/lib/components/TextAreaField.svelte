<script lang="ts">
	type Props = {
		label: string;
		name: string;
		value?: string;
		rows?: number;
		maxlength?: number;
		error?: string;
		hint?: string;
	};

	let { label, name, value = $bindable(''), rows = 3, maxlength, error, hint }: Props = $props();

	const id = $props.id();
	const describedBy = $derived(
		[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
	);
</script>

<div>
	<label for={id} class="label">{label}</label>
	<textarea
		{id}
		{name}
		{rows}
		{maxlength}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class={['input mt-1.5', error && 'input-invalid']}></textarea>
	{#if hint}
		<p id="{id}-hint" class="mt-1.5 text-xs text-fg-muted">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1.5 text-sm text-danger">{error}</p>
	{/if}
</div>
