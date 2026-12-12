<script lang="ts">
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		action?: string;
		submitLabel: string;
		initial: { name: string; title: string; email: string; phone: string };
		values?: Record<string, string>;
		errors?: Record<string, string>;
		/** More fields, after the profile and before the button. */
		children?: Snippet;
	};

	let { action, submitLabel, initial, values, errors, children }: Props = $props();
</script>

<form method="POST" {action} use:enhance={keepValues} class="max-w-lg space-y-4">
	<Field
		label={m.staff_name()}
		name="name"
		autocomplete="off"
		required
		value={values?.name ?? initial.name}
		error={errors?.name}
	/>
	<Field
		label={m.staff_job_title()}
		name="title"
		autocomplete="off"
		value={values?.title ?? initial.title}
		error={errors?.title}
	/>
	<Field
		label={m.staff_email()}
		name="email"
		type="email"
		autocomplete="off"
		value={values?.email ?? initial.email}
		error={errors?.email}
	/>
	<Field
		label={m.staff_phone()}
		name="phone"
		type="tel"
		autocomplete="off"
		value={values?.phone ?? initial.phone}
		error={errors?.phone}
	/>
	{@render children?.()}
	<button type="submit" class="btn btn-primary">{submitLabel}</button>
</form>
