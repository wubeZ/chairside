<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		action?: string;
		submitLabel: string;
		currency: string;
		categories: string[];
		initial: {
			name: string;
			category: string;
			price: string;
			durationMinutes: string;
			bufferMinutes: string;
		};
		values?: Record<string, string>;
		errors?: Record<string, string>;
	};

	let { action, submitLabel, currency, categories, initial, values, errors }: Props = $props();
</script>

<form method="POST" {action} use:enhance={keepValues} class="max-w-lg space-y-4">
	<Field
		label={m.service_name()}
		name="name"
		required
		value={values?.name ?? initial.name}
		error={errors?.name}
	/>
	<Field
		label={m.service_category()}
		name="category"
		required
		list="service-categories"
		autocomplete="off"
		hint={m.service_category_hint()}
		value={values?.category ?? initial.category}
		error={errors?.category}
	/>
	<datalist id="service-categories">
		{#each categories as category (category)}
			<option value={category}></option>
		{/each}
	</datalist>
	<Field
		label={m.service_price({ currency })}
		name="price"
		inputmode="decimal"
		required
		value={values?.price ?? initial.price}
		error={errors?.price}
	/>
	<Field
		label={m.service_duration()}
		name="durationMinutes"
		type="number"
		min={5}
		max={720}
		step={5}
		required
		value={values?.durationMinutes ?? initial.durationMinutes}
		error={errors?.durationMinutes}
	/>
	<Field
		label={m.service_buffer()}
		name="bufferMinutes"
		type="number"
		min={0}
		max={120}
		step={5}
		hint={m.service_buffer_hint()}
		value={values?.bufferMinutes ?? initial.bufferMinutes}
		error={errors?.bufferMinutes}
	/>
	<button type="submit" class="btn btn-primary">{submitLabel}</button>
</form>
