<script lang="ts">
	import { resolve } from '$app/paths';
	import AppointmentForm from '#lib/components/AppointmentForm.svelte';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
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
	<p class="mb-2 text-sm">
		<a class="link" href={resolve('/(app)/calendar')}>{m.common_cancel()}</a>
	</p>
	<h1 class="page-title mb-4">
		{m.appointment_new_title({ location: data.booking.locationName })}
	</h1>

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
	/>
{/if}
