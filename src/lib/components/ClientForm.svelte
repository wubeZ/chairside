<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		submitLabel: string;
		initial: {
			firstName: string;
			lastName: string;
			email: string;
			phone: string;
			preferences: string;
			allergies: string;
		};
		values?: Record<string, string>;
		errors?: Record<string, string>;
		/** Set after a duplicate warning, so the next submit adds the client anyway. */
		addAnyway?: boolean;
	};

	let { submitLabel, initial, values, errors, addAnyway = false }: Props = $props();
</script>

<form method="POST" use:enhance={keepValues} class="max-w-lg space-y-4">
	<div class="grid gap-4 sm:grid-cols-2">
		<Field
			label={m.client_first_name()}
			name="firstName"
			autocomplete="off"
			required
			value={values?.firstName ?? initial.firstName}
			error={errors?.firstName}
		/>
		<Field
			label={m.client_last_name()}
			name="lastName"
			autocomplete="off"
			value={values?.lastName ?? initial.lastName}
			error={errors?.lastName}
		/>
	</div>
	<Field
		label={m.client_email()}
		name="email"
		type="email"
		autocomplete="off"
		value={values?.email ?? initial.email}
		error={errors?.email}
	/>
	<Field
		label={m.client_phone()}
		name="phone"
		type="tel"
		autocomplete="off"
		value={values?.phone ?? initial.phone}
		error={errors?.phone}
	/>
	<TextAreaField
		label={m.client_allergies()}
		name="allergies"
		rows={2}
		hint={m.client_allergies_hint()}
		value={values?.allergies ?? initial.allergies}
		error={errors?.allergies}
	/>
	<TextAreaField
		label={m.client_preferences()}
		name="preferences"
		hint={m.client_preferences_hint()}
		value={values?.preferences ?? initial.preferences}
		error={errors?.preferences}
	/>
	{#if addAnyway}
		<input type="hidden" name="addAnyway" value="1" />
	{/if}
	<button type="submit" class="btn btn-primary">{submitLabel}</button>
</form>
