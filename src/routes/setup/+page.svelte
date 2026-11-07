<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { currencyOptions, localeOptions, timeZoneOptions } from '#lib/settings-options.ts';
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

<div class="flex min-h-screen flex-col items-center bg-neutral-50 px-4 py-12">
	<header class="mb-6">
		<p class="text-lg font-semibold text-accent-700">{m.app_name()}</p>
	</header>
	<main class="w-full max-w-lg rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
		<h1 class="page-title">{m.setup_title()}</h1>
		<p class="mt-1 mb-4 text-sm text-neutral-700">{m.setup_intro()}</p>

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

			<h2 class="section-title pt-2">{m.setup_first_location()}</h2>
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
	</main>
</div>
