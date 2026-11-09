<script lang="ts">
	import { resolve } from '$app/paths';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import { defaultOpeningHours } from '#lib/opening-hours.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.locations_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.locations_new_title()}
	back={{ href: resolve('/(app)/settings/locations'), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<LocationForm
		submitLabel={m.locations_create()}
		locale={data.company.locale}
		initial={{ name: '', address: '', phone: '', timeZone: data.defaultTimeZone }}
		hours={defaultOpeningHours()}
		values={form?.values}
		errors={form?.errors}
	/>
</div>
