<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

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

	const client = $derived(data.client);
	const name = $derived(`${client.firstName} ${client.lastName}`.trim());
	const locale = $derived(data.company.locale);
	const stylistOptions = $derived([
		{ value: '', label: m.note_stylist_none() },
		...data.stylists.map((person) => ({ value: person.id, label: person.name }))
	]);

	// The visit is usually today, in the browser's own time zone.
	let today = '';
	let visitDate = $state('');
	onMount(() => {
		const now = new Date();
		const pad = (value: number) => String(value).padStart(2, '0');
		today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
		visitDate = today;
	});
</script>

<svelte:head>
	<title>{name} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/clients')}>{m.client_back()}</a>
</p>

<div class="mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{name}</h1>
	<div class="flex flex-wrap gap-2">
		{#if !client.archivedAt}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
			<a class="btn btn-primary" href={`${resolve('/(app)/calendar/new')}?client=${client.id}`}>
				{m.client_book()}
			</a>
		{/if}
		<a class="btn btn-secondary" href={resolve('/(app)/clients/[id]/edit', { id: client.id })}>
			{m.client_edit()}
		</a>
	</div>
</div>

<div class="max-w-3xl space-y-8">
	{#if client.archivedAt}
		<p class="rounded-md border border-neutral-300 bg-neutral-100 px-3 py-2 text-sm">
			{m.client_archived_notice()}
		</p>
	{/if}

	{#if client.allergies}
		<section
			aria-labelledby="allergies-heading"
			class="rounded-md border border-red-300 bg-red-50 px-4 py-3"
		>
			<h2 id="allergies-heading" class="font-semibold text-red-900">{m.client_allergies()}</h2>
			<p class="mt-1 text-sm whitespace-pre-wrap text-red-900">{client.allergies}</p>
		</section>
	{/if}

	<section aria-labelledby="contact-heading">
		<h2 id="contact-heading" class="section-title mb-2">{m.client_contact()}</h2>
		{#if client.email || client.phone}
			<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
				{#if client.email}
					<dt class="text-neutral-700">{m.client_email()}</dt>
					<dd>{client.email}</dd>
				{/if}
				{#if client.phone}
					<dt class="text-neutral-700">{m.client_phone()}</dt>
					<dd>{client.phone}</dd>
				{/if}
			</dl>
		{:else}
			<p class="text-sm text-neutral-700">{m.client_no_contact()}</p>
		{/if}
	</section>

	{#if client.preferences}
		<section aria-labelledby="preferences-heading">
			<h2 id="preferences-heading" class="section-title mb-2">{m.client_preferences()}</h2>
			<p class="text-sm whitespace-pre-wrap">{client.preferences}</p>
		</section>
	{/if}

	<section aria-labelledby="history-heading">
		<h2 id="history-heading" class="section-title mb-3">{m.history_title()}</h2>

		{#if data.appointments.length === 0 && data.notes.length === 0}
			<p class="text-sm text-neutral-700">{m.history_empty()}</p>
		{/if}

		{#if data.appointments.length > 0}
			<h3 class="mb-2 font-medium">{m.history_appointments_title()}</h3>
			<div class="mb-4 overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.history_when()}</th>
							<th scope="col">{m.history_location()}</th>
							<th scope="col">{m.history_stylist()}</th>
							<th scope="col">{m.history_services()}</th>
							<th scope="col">{m.history_price()}</th>
							<th scope="col">{m.history_paid()}</th>
							<th scope="col">{m.appointment_status()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.appointments as appointment (appointment.id)}
							<tr>
								<td>
									<a class="link" href={resolve('/(app)/calendar/[id]', { id: appointment.id })}>
										{appointment.when}
									</a>
								</td>
								<td>{appointment.locationName}</td>
								<td>{appointment.staffName}</td>
								<td>{appointment.serviceNames}</td>
								<td>{formatMoney(appointment.totalMinor, data.company.currency, locale)}</td>
								<td>
									{#if appointment.paidMinor !== null && appointment.paidMethod}
										{formatMoney(appointment.paidMinor, data.company.currency, locale)}
										({methodLabels[appointment.paidMethod]()})
									{/if}
								</td>
								<td>{statusLabels[appointment.status]?.()}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if data.notes.length > 0}
			<h3 class="mb-2 font-medium">{m.history_notes_title()}</h3>
			<ul class="space-y-3">
				{#each data.notes as note (note.id)}
					{@const date = formatDate(note.visitDate, locale)}
					<li class="rounded-md border border-neutral-200 p-4">
						<div class="flex flex-wrap items-start justify-between gap-2">
							<h3 class="font-medium">
								{date}{#if note.staffName}<span class="font-normal text-neutral-700">
										&nbsp;· {note.staffName}</span
									>{/if}
							</h3>
							<form
								method="POST"
								action="?/deleteNote"
								use:enhance={({ cancel }) => {
									if (!confirm(m.note_delete_confirm({ date }))) cancel();
								}}
							>
								<input type="hidden" name="id" value={note.id} />
								<button
									type="submit"
									class="btn btn-secondary"
									aria-label={m.note_delete_named({ date })}
								>
									{m.note_delete()}
								</button>
							</form>
						</div>
						{#if note.formula}
							<h4 class="mt-2 text-sm font-medium text-neutral-800">{m.note_formula()}</h4>
							<p class="text-sm whitespace-pre-wrap">{note.formula}</p>
						{/if}
						{#if note.notes}
							<h4 class="mt-2 text-sm font-medium text-neutral-800">{m.note_notes()}</h4>
							<p class="text-sm whitespace-pre-wrap">{note.notes}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section aria-labelledby="add-note-heading">
		<h2 id="add-note-heading" class="section-title mb-3">{m.note_add_title()}</h2>
		<form
			method="POST"
			action="?/addNote"
			class="max-w-lg space-y-3"
			use:enhance={() =>
				async ({ result, update }) => {
					await update();
					if (result.type === 'success') visitDate = today;
				}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<Field
					label={m.note_visit_date()}
					name="visitDate"
					type="date"
					required
					bind:value={visitDate}
					error={form?.errors?.visitDate}
				/>
				<SelectField
					label={m.note_stylist()}
					name="staffId"
					options={stylistOptions}
					value={form?.values?.staffId ?? ''}
					error={form?.errors?.staffId}
				/>
			</div>
			<TextAreaField
				label={m.note_formula()}
				name="formula"
				hint={m.note_formula_hint()}
				value={form?.values?.formula ?? ''}
				error={form?.errors?.formula}
			/>
			<TextAreaField
				label={m.note_notes()}
				name="notes"
				value={form?.values?.notes ?? ''}
				error={form?.errors?.notes}
			/>
			<button type="submit" class="btn btn-primary">{m.note_add()}</button>
		</form>
	</section>

	<form
		method="POST"
		action="?/setArchived"
		class="border-t border-neutral-200 pt-4"
		use:enhance={({ cancel }) => {
			if (!client.archivedAt && !confirm(m.client_archive_confirm({ name }))) cancel();
		}}
	>
		<input type="hidden" name="archived" value={client.archivedAt ? 'false' : 'true'} />
		<button type="submit" class={client.archivedAt ? 'btn btn-secondary' : 'btn btn-danger'}>
			{client.archivedAt ? m.client_unarchive() : m.client_archive()}
		</button>
	</form>

	{#if data.role === 'owner'}
		<section
			aria-labelledby="privacy-heading"
			class="space-y-4 rounded-md border border-neutral-300 p-4"
		>
			<h2 id="privacy-heading" class="section-title">{m.client_privacy()}</h2>
			<div>
				<p class="mb-2 text-sm text-neutral-700">{m.client_export_intro()}</p>
				<!-- A file download, so the browser must load it rather than the client router. -->
				<a
					class="btn btn-secondary"
					href={resolve('/(app)/clients/[id]/export', { id: client.id })}
					download
					data-sveltekit-reload
				>
					{m.client_export()}
				</a>
			</div>
			<form
				method="POST"
				action="?/deleteClient"
				class="space-y-3 border-t border-neutral-200 pt-4"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<p class="text-sm text-neutral-700">{m.client_delete_intro()}</p>
				<FormMessage kind="error" message={form?.deleteError} />
				<Field
					label={m.client_delete_confirm_label({ name })}
					name="confirmName"
					autocomplete="off"
					required
				/>
				<button type="submit" class="btn btn-danger">{m.client_delete()}</button>
			</form>
		</section>
	{/if}
</div>
