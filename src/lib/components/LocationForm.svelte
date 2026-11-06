<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import OpeningHoursEditor from '#lib/components/OpeningHoursEditor.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import type { OpeningHours } from '#lib/opening-hours.ts';
	import { timeZoneOptions } from '#lib/settings-options.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		action?: string;
		submitLabel: string;
		locale: string;
		initial: { name: string; address: string; phone: string; timeZone: string };
		hours: OpeningHours;
		values?: Record<string, string>;
		errors?: Record<string, string>;
	};

	let { action, submitLabel, locale, initial, hours, values, errors }: Props = $props();

	const timeZones = timeZoneOptions();
</script>

<form method="POST" {action} use:enhance={keepValues} class="max-w-2xl space-y-4">
	<Field
		label={m.location_name()}
		name="name"
		required
		value={values?.name ?? initial.name}
		error={errors?.name}
	/>
	<Field
		label={m.location_address()}
		name="address"
		autocomplete="street-address"
		value={values?.address ?? initial.address}
		error={errors?.address}
	/>
	<Field
		label={m.location_phone()}
		name="phone"
		type="tel"
		value={values?.phone ?? initial.phone}
		error={errors?.phone}
	/>
	<SelectField
		label={m.location_time_zone()}
		name="timeZone"
		required
		options={timeZones}
		value={values?.timeZone ?? initial.timeZone}
		error={errors?.timeZone}
	/>
	<OpeningHoursEditor {hours} {locale} error={errors?.openingHours} />
	<button type="submit" class="btn btn-primary">{submitLabel}</button>
</form>
