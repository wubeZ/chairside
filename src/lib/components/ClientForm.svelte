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
			emailReminders: boolean;
		};
		values?: Record<string, string>;
		errors?: Record<string, string>;
		/** Set after a duplicate warning, so the next submit adds the client anyway. */
		addAnyway?: boolean;
	};

	let { submitLabel, initial, values, errors, addAnyway = false }: Props = $props();

	const remindersChecked = $derived(
		values?.emailReminders ? values.emailReminders === 'true' : initial.emailReminders
	);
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
	<div>
		<!-- Unchecked boxes send nothing, so this hidden "false" is what an unticked box saves. -->
		<input type="hidden" name="emailReminders" value="false" />
		<label class="flex min-h-9 items-center gap-2 text-sm">
			<input
				type="checkbox"
				name="emailReminders"
				value="true"
				checked={remindersChecked}
				aria-describedby="email-reminders-hint"
			/>
			{m.client_email_reminders()}
		</label>
		<p id="email-reminders-hint" class="text-xs text-fg-muted">{m.client_email_reminders_hint()}</p>
	</div>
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
