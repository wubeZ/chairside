<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppointmentForm from '#lib/components/AppointmentForm.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const appointment = $derived(data.appointment);

	const statusLabels: Record<string, () => string> = {
		booked: () => m.status_booked(),
		completed: () => m.status_completed(),
		cancelled: () => m.status_cancelled(),
		no_show: () => m.status_no_show()
	};

	const price = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);
	const backHref = $derived(`${resolve('/(app)/calendar')}?date=${appointment.date}&view=day`);
</script>

<svelte:head>
	<title>{m.appointment_title({ location: appointment.locationName })} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
	<a class="link" href={backHref}>{m.appointment_back()}</a>
</p>
<h1 class="page-title mb-4">{m.appointment_title({ location: appointment.locationName })}</h1>

<div class="max-w-2xl space-y-8">
	{#if appointment.clientAllergies}
		<section
			aria-labelledby="allergies-heading"
			class="rounded-md border border-red-300 bg-red-50 px-4 py-3"
		>
			<h2 id="allergies-heading" class="font-semibold text-red-900">{m.client_allergies()}</h2>
			<p class="mt-1 text-sm whitespace-pre-wrap text-red-900">{appointment.clientAllergies}</p>
		</section>
	{/if}

	<section aria-label={m.appointment_when()}>
		<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
			<dt class="text-neutral-700">{m.appointment_status()}</dt>
			<dd class="font-medium">{statusLabels[appointment.status]?.()}</dd>
			<dt class="text-neutral-700">{m.appointment_when()}</dt>
			<dd>{appointment.whenLabel}</dd>
			<dt class="text-neutral-700">{m.appointment_client()}</dt>
			<dd>
				<a class="link" href={resolve('/(app)/clients/[id]', { id: appointment.clientId })}>
					{appointment.clientName}
				</a>
			</dd>
			<dt class="text-neutral-700">{m.appointment_stylist()}</dt>
			<dd>{appointment.staffName}</dd>
			<dt class="text-neutral-700">{m.appointment_services()}</dt>
			<dd>
				{appointment.services.map((line) => line.name).join(', ')}
				({price(appointment.totalMinor)})
			</dd>
			{#if appointment.notes}
				<dt class="text-neutral-700">{m.appointment_notes()}</dt>
				<dd class="whitespace-pre-wrap">{appointment.notes}</dd>
			{/if}
		</dl>
	</section>

	<section class="space-y-2" aria-label={m.appointment_status()}>
		<FormMessage kind="error" message={form?.statusMessage} />
		<form method="POST" action="?/setStatus" use:enhance class="flex flex-wrap gap-2">
			{#if appointment.status === 'booked'}
				<button type="submit" name="status" value="completed" class="btn btn-primary">
					{m.appointment_complete()}
				</button>
				<button type="submit" name="status" value="no_show" class="btn btn-secondary">
					{m.appointment_no_show()}
				</button>
				<button
					type="submit"
					name="status"
					value="cancelled"
					class="btn btn-danger"
					onclick={(event) => {
						if (!confirm(m.appointment_cancel_confirm())) event.preventDefault();
					}}
				>
					{m.appointment_cancel()}
				</button>
			{:else}
				<button type="submit" name="status" value="booked" class="btn btn-secondary">
					{m.appointment_reopen()}
				</button>
			{/if}
		</form>
	</section>

	{#if appointment.status === 'booked'}
		<section aria-labelledby="edit-heading">
			<h2 id="edit-heading" class="section-title mb-3">{m.appointment_edit()}</h2>
			{#key appointment.id}
				<AppointmentForm
					action="?/save"
					submitLabel={m.appointment_save()}
					confirmLabel={m.appointment_save_anyway()}
					currency={data.company.currency}
					locale={data.company.locale}
					services={data.services}
					stylists={data.stylists}
					initial={data.initial}
					errors={form?.errors}
					message={form?.message}
					warnings={form?.warnings}
				/>
			{/key}
		</section>
	{:else}
		<p class="text-sm text-neutral-700">{m.appointment_locked()}</p>
	{/if}
</div>
