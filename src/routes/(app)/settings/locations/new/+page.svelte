<script lang="ts">
	import { resolve } from '$app/paths';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import { defaultOpeningHours } from '#lib/opening-hours.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.locations_new_title()} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/settings/locations')}>{m.common_cancel()}</a>
</p>
<h1 class="page-title mb-4">{m.locations_new_title()}</h1>

<LocationForm
	submitLabel={m.locations_create()}
	locale={data.company.locale}
	initial={{ name: '', address: '', phone: '', timeZone: data.defaultTimeZone }}
	hours={defaultOpeningHours()}
	values={form?.values}
	errors={form?.errors}
/>
