<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import Field from '#lib/components/Field.svelte';
	import LocationMap from '#lib/components/LocationMap.svelte';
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
		initial: {
			name: string;
			address: string;
			phone: string;
			timeZone: string;
			latitude?: number | null;
			longitude?: number | null;
		};
		hours: OpeningHours;
		values?: Record<string, string>;
		errors?: Record<string, string>;
	};

	let { action, submitLabel, locale, initial, hours, values, errors }: Props = $props();

	const timeZones = timeZoneOptions();

	// The map reads the address as it's typed, and the pin is sent with the form.
	let address = $state(untrack(() => values?.address ?? initial.address));
	let latitude = $state<number | null>(untrack(() => initial.latitude ?? null));
	let longitude = $state<number | null>(untrack(() => initial.longitude ?? null));
</script>

<form method="POST" {action} use:enhance={keepValues} class="space-y-5">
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
		bind:value={address}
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
	<input type="hidden" name="latitude" value={latitude ?? ''} />
	<input type="hidden" name="longitude" value={longitude ?? ''} />
	<LocationMap bind:latitude bind:longitude {address} error={errors?.latitude} />
	<OpeningHoursEditor {hours} {locale} error={errors?.openingHours} />
	<button type="submit" class="btn btn-primary">{submitLabel}</button>
</form>
