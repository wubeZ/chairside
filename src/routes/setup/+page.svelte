<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { currencyOptions, localeOptions, timeZoneOptions } from '#lib/settings-options.ts';
	import AuthShell from '#lib/components/ui/AuthShell.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	const currencies = currencyOptions('en');
	const locales = localeOptions();
	const timeZones = timeZoneOptions();

	let timeZone = $state('UTC');

	// Start from the browser's time zone, which is usually right for the first location.
	onMount(() => {
		const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (timeZones.some((option) => option.value === detected)) timeZone = detected;
	});
</script>

<svelte:head>
	<title>{m.setup_title()} - {m.app_name()}</title>
</svelte:head>

<AuthShell wide>
	<div class="card p-6 sm:p-8">
		<h1 class="page-title">{m.setup_title()}</h1>
		<p class="mt-1 mb-6 text-sm text-fg-muted">{m.setup_intro()}</p>

		<form method="POST" use:enhance={keepValues} class="space-y-4">
			<Field
				label={m.company_name()}
				name="name"
				autocomplete="organization"
				required
				value={form?.values?.name ?? ''}
				error={form?.errors?.name}
			/>
			<SelectField
				label={m.company_currency()}
				name="currency"
				required
				options={currencies}
				value={form?.values?.currency ?? 'USD'}
				error={form?.errors?.currency}
			/>
			<SelectField
				label={m.company_locale()}
				name="locale"
				required
				options={locales}
				value={form?.values?.locale ?? 'en-US'}
				error={form?.errors?.locale}
			/>

			<h2 class="section-title border-t border-border pt-5">{m.setup_first_location()}</h2>
			<Field
				label={m.location_name()}
				name="locationName"
				required
				value={form?.values?.locationName ?? ''}
				error={form?.errors?.locationName}
			/>
			<SelectField
				label={m.location_time_zone()}
				name="timeZone"
				required
				options={timeZones}
				bind:value={timeZone}
				error={form?.errors?.timeZone}
			/>

			<button type="submit" class="btn btn-primary w-full">{m.setup_submit()}</button>
		</form>
	</div>
</AuthShell>
