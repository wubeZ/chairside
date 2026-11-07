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
	<label for={id} class="block text-sm font-medium text-neutral-800">{label}</label>
	<textarea
		{id}
		{name}
		{rows}
		{maxlength}
		bind:value
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		class={[
			'mt-1 block w-full rounded-md shadow-sm',
			error
				? 'border-red-700 focus:border-red-700 focus:ring-red-700'
				: 'border-neutral-400 focus:border-accent-700 focus:ring-accent-700'
		]}></textarea>
	{#if hint}
		<p id="{id}-hint" class="mt-1 text-sm text-neutral-600">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" role="alert" class="mt-1 text-sm text-red-800">{error}</p>
	{/if}
</div>
