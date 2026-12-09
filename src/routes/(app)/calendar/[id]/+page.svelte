<script lang="ts">
	import { Banknote, CalendarX, RotateCcw, TriangleAlert, UserX } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AppointmentForm from '#lib/components/AppointmentForm.svelte';
	import Field from '#lib/components/Field.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { formatDate } from '#lib/dates.ts';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import SelectField from '#lib/components/SelectField.svelte';
	import { formatMoney, minorToInput } from '#lib/money.ts';
	import { methodLabel, paymentEventText } from '#lib/payments.ts';
	import { ask } from '#lib/confirm.svelte.ts';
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

	const tipMethodOptions = [
		{ value: 'card', label: m.payment_method_card() },
		{ value: 'cash', label: m.payment_method_cash() },
		{ value: 'other', label: m.payment_method_other() }
	];

	/** Methods that paid for the services, or all of them if nothing was charged. */
	const paidParts = $derived.by(() => {
		const parts = appointment.payment?.parts ?? [];
		const charged = parts.filter((part) => part.amountMinor > 0);
		return charged.length > 0 ? charged : parts;
	});

	const price = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);
	const backHref = $derived(`${resolve('/(app)/calendar')}?date=${appointment.date}&view=day`);
	// Who and what, so a front desk with several appointments open can tell the tabs apart.
	const title = $derived(appointment.clientName || m.client_deleted_name());
</script>

<svelte:head>
	<title>{title} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	{title}
	description={m.appointment_subtitle({
		services: appointment.services.map((line) => line.name).join(', '),
		location: appointment.locationName,
		when: appointment.whenLabel
	})}
	back={{ href: backHref, label: m.appointment_back() }}
/>

<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
	<div class="space-y-6">
		{#if appointment.clientAllergies}
			<section
				aria-labelledby="allergies-heading"
				class="rounded-xl border border-danger/40 bg-danger-soft p-4"
			>
				<h2 id="allergies-heading" class="flex items-center gap-2 font-semibold text-danger">
					<TriangleAlert class="size-4" aria-hidden="true" />
					{m.client_allergies()}
				</h2>
				<p class="mt-1.5 text-sm whitespace-pre-wrap text-danger">{appointment.clientAllergies}</p>
			</section>
		{/if}

		<section aria-label={m.appointment_when()} class="card">
			<div class="card-header">
				<h2 class="section-title">{m.appointment_summary()}</h2>
				<span class="flex flex-wrap items-center gap-2">
					{#if appointment.source === 'online'}
						<Badge tone="info">{m.booking_online_badge()}</Badge>
					{/if}
					<StatusBadge status={appointment.status} />
				</span>
			</div>
			<dl class="card-body grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
				<dt class="text-fg-muted">{m.appointment_status()}</dt>
				<dd class="font-medium">{statusLabels[appointment.status]?.()}</dd>
				<dt class="text-fg-muted">{m.appointment_when()}</dt>
				<dd>{appointment.whenLabel}</dd>
				<dt class="text-fg-muted">{m.appointment_client()}</dt>
				<dd>
					{#if appointment.clientDeletedAt || !data.canEdit}
						{appointment.clientName}
					{:else}
						<a class="link" href={resolve('/(app)/clients/[id]', { id: appointment.clientId })}>
							{appointment.clientName}
						</a>
					{/if}
				</dd>
				{#if appointment.clientPhone}
					<dt class="text-fg-muted">{m.appointment_client_phone()}</dt>
					<dd>
						<a class="link" href="tel:{appointment.clientPhone}">{appointment.clientPhone}</a>
					</dd>
				{/if}
				<dt class="text-fg-muted">{m.appointment_stylist()}</dt>
				<dd class={['flex items-center gap-2', stylistClass(appointment.staffColor)]}>
					<span class="size-2.5 rounded-full bg-(--stylist)" aria-hidden="true"></span>
					{appointment.staffName}
				</dd>
				<dt class="text-fg-muted">{m.appointment_services()}</dt>
				<dd>
					<ul class="space-y-1">
						{#each appointment.services as line (line.serviceId)}
							<li class="flex justify-between gap-3">
								<span>{line.name}</span>
								<span class="text-fg-muted">{price(line.priceMinor)}</span>
							</li>
						{/each}
					</ul>
					<p class="mt-2 flex justify-between gap-3 border-t border-border pt-2 font-semibold">
						<span>{m.appointment_total_label()}</span>
						<span>{price(appointment.totalMinor)}</span>
					</p>
				</dd>
				{#if appointment.notes}
					<dt class="text-fg-muted">{m.appointment_notes()}</dt>
					<dd class="whitespace-pre-wrap">{appointment.notes}</dd>
				{/if}
			</dl>
		</section>

		{#if data.canEdit}
			<section class="space-y-3" aria-label={m.appointment_status()}>
				<FormMessage kind="error" message={form?.statusMessage} />

				{#if appointment.payment}
					<div class="card card-body text-sm">
						<h2 class="flex items-center gap-2 font-semibold">
							<Banknote class="size-4 text-success" aria-hidden="true" />
							{m.payment_title()}
						</h2>
						<ul class="mt-2 text-lg font-semibold">
							{#each paidParts as part (part.method)}
								<li>
									{m.payment_summary({
										amount: price(part.amountMinor),
										method: methodLabel(part.method)
									})}
								</li>
							{/each}
						</ul>
						{#each appointment.payment.parts.filter((part) => part.tipMinor > 0) as part (part.method)}
							<p class="font-medium">
								{m.payment_tip_summary({
									amount: price(part.tipMinor),
									method: methodLabel(part.method)
								})}
							</p>
						{/each}
						<p class="text-fg-muted">
							{m.payment_recorded({ when: appointment.paymentRecordedLabel ?? '' })}
						</p>
						<form
							method="POST"
							action="?/removePayment"
							class="mt-3"
							use:enhance={async ({ cancel }) => {
								const confirmed = await ask({
									title: m.payment_remove_confirm(),
									message: m.payment_remove_confirm_detail(),
									confirmLabel: m.payment_remove(),
									danger: true
								});
								if (!confirmed) cancel();
							}}
						>
							<button type="submit" class="btn btn-secondary btn-sm">{m.payment_remove()}</button>
						</form>
					</div>
				{:else if appointment.status === 'booked' || appointment.status === 'completed'}
					<form
						method="POST"
						action="?/complete"
						class="card card-body space-y-4"
						use:enhance={() =>
							({ update }) =>
								update({ reset: false })}
					>
						<h2 class="section-title">
							{appointment.status === 'booked' ? m.payment_complete_title() : m.payment_missing()}
						</h2>
						<fieldset aria-describedby="paid-by-hint">
							<legend class="label">{m.payment_paid_by()}</legend>
							<p id="paid-by-hint" class="mt-0.5 text-xs text-fg-muted">
								{m.payment_paid_by_hint()}
							</p>
							<div class="mt-2 grid gap-4 sm:grid-cols-3">
								{#each tipMethodOptions as option (option.value)}
									<Field
										label={m.payment_method_amount({
											method: option.label,
											currency: data.company.currency
										})}
										name={option.value}
										inputmode="decimal"
										value={form?.paymentValues
											? (form.paymentValues[option.value] ?? '')
											: option.value === 'card'
												? minorToInput(appointment.totalMinor, data.company.currency)
												: ''}
										error={form?.paymentErrors?.[option.value]}
									/>
								{/each}
							</div>
						</fieldset>
						<div class="grid gap-4 sm:grid-cols-2">
							<Field
								label={m.payment_tip({ currency: data.company.currency })}
								name="tip"
								inputmode="decimal"
								hint={m.payment_tip_hint()}
								value={form?.paymentValues?.tip ?? ''}
								error={form?.paymentErrors?.tip}
							/>
							<SelectField
								label={m.payment_tip_method()}
								name="tipMethod"
								options={tipMethodOptions}
								value={form?.paymentValues?.tipMethod ?? 'card'}
								error={form?.paymentErrors?.tipMethod}
							/>
						</div>
						<button type="submit" class="btn btn-primary w-full">
							{appointment.status === 'booked' ? m.appointment_complete() : m.payment_record()}
						</button>
					</form>
				{/if}

				<form method="POST" action="?/setStatus" use:enhance class="flex flex-wrap gap-2">
					{#if appointment.status === 'booked'}
						<button type="submit" name="status" value="no_show" class="btn btn-secondary">
							<UserX class="size-4" aria-hidden="true" />
							{m.appointment_no_show()}
						</button>
						<button
							type="submit"
							name="status"
							value="cancelled"
							class="btn btn-secondary text-danger hover:text-danger"
							onclick={async (event) => {
								// Ask first, then submit with this button so its status value is sent.
								const button = event.currentTarget;
								event.preventDefault();
								const confirmed = await ask({
									title: m.appointment_cancel_confirm(),
									message: m.appointment_cancel_confirm_detail(),
									confirmLabel: m.appointment_cancel(),
									dismissLabel: m.appointment_keep(),
									danger: true
								});
								if (confirmed) button.form?.requestSubmit(button);
							}}
						>
							<CalendarX class="size-4" aria-hidden="true" />
							{m.appointment_cancel()}
						</button>
					{:else if !appointment.payment}
						<button type="submit" name="status" value="booked" class="btn btn-secondary">
							<RotateCcw class="size-4" aria-hidden="true" />
							{m.appointment_reopen()}
						</button>
					{:else}
						<p class="text-sm text-fg-muted">{m.appointment_reopen_paid()}</p>
					{/if}
				</form>
			</section>

			{#if data.paymentEvents.length > 0}
				<section aria-labelledby="payment-history-heading" class="card">
					<div class="card-header">
						<h2 id="payment-history-heading" class="section-title">{m.payment_history()}</h2>
					</div>
					<ul class="card-body space-y-2 text-sm">
						{#each data.paymentEvents as event (event.id)}
							<li>
								{paymentEventText(
									{
										action: event.action,
										actor: event.actorName,
										amount: price(event.amountMinor)
									},
									event.tipMinor > 0 ? price(event.tipMinor) : null
								)}
								<span class="block text-xs text-fg-muted">{event.when}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{@render notesCard()}
		{/if}
	</div>

	{#if !data.canEdit}
		{@render notesCard()}
	{:else if appointment.status === 'booked'}
		<section aria-labelledby="edit-heading" class="card h-fit">
			<div class="card-header">
				<h2 id="edit-heading" class="section-title">{m.appointment_edit()}</h2>
			</div>
			<div class="card-body">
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
						freeTimes={{ locationId: appointment.locationId, excludeId: appointment.id }}
					/>
				{/key}
			</div>
		</section>
	{:else if !appointment.payment}
		<p class="text-sm text-fg-muted">{m.appointment_locked()}</p>
	{/if}
</div>

{#snippet notesCard()}
	{#if !appointment.clientDeletedAt}
		<section aria-labelledby="notes-heading" class="card h-fit">
			<div class="card-header">
				<h2 id="notes-heading" class="section-title">{m.history_notes_title()}</h2>
			</div>
			<div class="card-body space-y-4">
				{#if data.formulaNotes.length === 0}
					<p class="text-sm text-fg-muted">{m.appointment_notes_none()}</p>
				{:else}
					<ul class="space-y-3">
						{#each data.formulaNotes as note (note.id)}
							<li class="rounded-lg border border-border bg-canvas p-4">
								<h3 class="text-sm font-medium">
									{formatDate(note.visitDate, data.company.locale)}
									{#if note.staffName}<span class="font-normal text-fg-muted">
											{m.client_summary_with({ name: note.staffName })}
										</span>{/if}
								</h3>
								{#if note.formula}
									<p class="mt-2 text-xs font-medium text-fg-muted">{m.note_formula()}</p>
									<p class="mt-0.5 font-mono text-sm whitespace-pre-wrap">{note.formula}</p>
								{/if}
								{#if note.notes}
									<p class="mt-2 text-xs font-medium text-fg-muted">{m.note_notes()}</p>
									<p class="mt-0.5 text-sm whitespace-pre-wrap">{note.notes}</p>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}

				<form
					method="POST"
					action="?/addNote"
					class="space-y-4 border-t border-border pt-4"
					aria-labelledby="add-note-heading"
					use:enhance
				>
					<h3 id="add-note-heading" class="text-sm font-semibold">
						{m.appointment_note_add_title()}
					</h3>
					<FormMessage kind="error" message={form?.noteMessage} />
					<TextAreaField
						label={m.note_formula()}
						name="formula"
						hint={m.note_formula_hint()}
						value={form?.noteValues?.formula ?? ''}
						error={form?.noteErrors?.formula}
					/>
					<TextAreaField
						label={m.note_notes()}
						name="notes"
						value={form?.noteValues?.notes ?? ''}
						error={form?.noteErrors?.notes}
					/>
					<button type="submit" class="btn btn-primary">{m.note_add()}</button>
				</form>
			</div>
		</section>
	{/if}
{/snippet}

<Toast message={form?.noteAdded ? m.appointment_note_added() : undefined} source={form} />
