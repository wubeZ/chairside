<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppointmentForm from '#lib/components/AppointmentForm.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { formatMoney, minorToInput } from '#lib/money.ts';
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

	const methodLabels = {
		cash: () => m.payment_method_cash(),
		card: () => m.payment_method_card(),
		other: () => m.payment_method_other()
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
				{#if appointment.clientDeletedAt}
					{appointment.clientName}
				{:else}
					<a class="link" href={resolve('/(app)/clients/[id]', { id: appointment.clientId })}>
						{appointment.clientName}
					</a>
				{/if}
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

	<section class="space-y-3" aria-label={m.appointment_status()}>
		<FormMessage kind="error" message={form?.statusMessage} />

		{#if appointment.payment}
			<div class="rounded-md border border-neutral-300 p-4 text-sm">
				<h2 class="font-medium">{m.payment_title()}</h2>
				<p class="mt-1">
					{m.payment_summary({
						amount: price(appointment.payment.amountMinor),
						method: methodLabels[appointment.payment.method]()
					})}
				</p>
				<p class="text-neutral-700">
					{m.payment_recorded({ when: appointment.paymentRecordedLabel ?? '' })}
				</p>
				<form
					method="POST"
					action="?/removePayment"
					class="mt-2"
					use:enhance={({ cancel }) => {
						if (!confirm(m.payment_remove_confirm())) cancel();
					}}
				>
					<button type="submit" class="btn btn-secondary">{m.payment_remove()}</button>
				</form>
			</div>
		{:else if appointment.status === 'booked' || appointment.status === 'completed'}
			<form
				method="POST"
				action="?/complete"
				class="rounded-md border border-neutral-300 p-4"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<h2 class="mb-2 text-sm font-medium">
					{appointment.status === 'booked' ? m.payment_complete_title() : m.payment_missing()}
				</h2>
				<div class="grid gap-3 sm:grid-cols-2">
					<Field
						label={m.payment_amount({ currency: data.company.currency })}
						name="amount"
						inputmode="decimal"
						required
						value={form?.paymentValues?.amount ??
							minorToInput(appointment.totalMinor, data.company.currency)}
						error={form?.paymentErrors?.amount}
					/>
					<SelectField
						label={m.payment_method()}
						name="method"
						required
						options={[
							{ value: 'card', label: m.payment_method_card() },
							{ value: 'cash', label: m.payment_method_cash() },
							{ value: 'other', label: m.payment_method_other() }
						]}
						value={form?.paymentValues?.method ?? 'card'}
						error={form?.paymentErrors?.method}
					/>
				</div>
				<button type="submit" class="btn btn-primary mt-3">
					{appointment.status === 'booked' ? m.appointment_complete() : m.payment_record()}
				</button>
			</form>
		{/if}

		<form method="POST" action="?/setStatus" use:enhance class="flex flex-wrap gap-2">
			{#if appointment.status === 'booked'}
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
			{:else if !appointment.payment}
				<button type="submit" name="status" value="booked" class="btn btn-secondary">
					{m.appointment_reopen()}
				</button>
			{:else}
				<p class="text-sm text-neutral-700">{m.appointment_reopen_paid()}</p>
			{/if}
		</form>
	</section>

	{#if data.paymentEvents.length > 0}
		<section aria-labelledby="payment-history-heading">
			<h2 id="payment-history-heading" class="section-title mb-2">{m.payment_history()}</h2>
			<ul class="space-y-1 text-sm">
				{#each data.paymentEvents as event (event.id)}
					<li>
						{event.action === 'payment_recorded'
							? m.audit_payment_recorded({
									actor: event.actorName,
									amount: price(event.amountMinor)
								})
							: m.audit_payment_removed({
									actor: event.actorName,
									amount: price(event.amountMinor)
								})}
						<span class="text-neutral-700">· {event.when}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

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
	{:else if !appointment.payment}
		<p class="text-sm text-neutral-700">{m.appointment_locked()}</p>
	{/if}
</div>
