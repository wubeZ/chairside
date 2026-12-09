<script lang="ts">
	import { resolve } from '$app/paths';
	import AppointmentForm from '#lib/components/AppointmentForm.svelte';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.calendar_new()} - {m.app_name()}</title>
</svelte:head>

{#if !data.booking}
	<ChooseLocation locations={data.locations} />
{:else}
	<PageHeader
		title={m.appointment_new_title({ location: data.booking.locationName })}
		back={{ href: resolve('/(app)/calendar'), label: m.common_cancel() }}
	/>

	<div class="card card-body max-w-3xl">
		<AppointmentForm
			submitLabel={m.appointment_book()}
			confirmLabel={m.appointment_book_anyway()}
			currency={data.company.currency}
			locale={data.company.locale}
			services={data.booking.services}
			stylists={data.booking.stylists}
			initial={data.booking.initial}
			errors={form?.errors}
			message={form?.message}
			warnings={form?.warnings}
			freeTimes={{ locationId: data.booking.locationId }}
		/>
	</div>
{/if}
