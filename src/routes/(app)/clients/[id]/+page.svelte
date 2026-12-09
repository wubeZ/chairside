<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		Archive,
		ArchiveRestore,
		CalendarPlus,
		Download,
		Mail,
		Pencil,
		Phone,
		Trash2,
		TriangleAlert
	} from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { formatMoney } from '#lib/money.ts';
	import { methodList } from '#lib/payments.ts';
	import { ask } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const client = $derived(data.client);
	const name = $derived(`${client.firstName} ${client.lastName}`.trim());
	const locale = $derived(data.company.locale);
	const money = (minor: number) => formatMoney(minor, data.company.currency, locale);
	const number = (value: number) => new Intl.NumberFormat(locale).format(value);
	const stylistOptions = $derived([
		{ value: '', label: m.note_stylist_none() },
		...data.stylists.map((person) => ({ value: person.id, label: person.name }))
	]);

	const editingId = $derived(form?.editNoteId ?? data.editingNoteId);

	/*
	 * Long-standing clients can have hundreds of visits and notes, so each list starts with the
	 * latest few. A note that is being edited, or that a link points to, is always shown.
	 */
	const FIRST_SHOWN = 10;
	let allVisits = $state(false);
	let allNotes = $state(false);
	let linkedNoteId = $state<string | null>(null);
	const visits = $derived(allVisits ? data.appointments : data.appointments.slice(0, FIRST_SHOWN));
	const notes = $derived.by(() => {
		const hidden = data.notes.slice(FIRST_SHOWN);
		const wanted = hidden.some((note) => note.id === editingId || note.id === linkedNoteId);
		return allNotes || wanted ? data.notes : data.notes.slice(0, FIRST_SHOWN);
	});

	/** Shows the rest of a list and moves focus to its first newly shown item. */
	async function showRest(list: 'visits' | 'notes') {
		if (list === 'visits') allVisits = true;
		else allNotes = true;
		await tick();
		const next = list === 'visits' ? data.appointments[FIRST_SHOWN] : data.notes[FIRST_SHOWN];
		const target =
			list === 'visits'
				? document.querySelector<HTMLElement>(`#visit-${next?.id} a`)
				: document.getElementById(`note-${next?.id}`);
		target?.focus();
	}

	// Saving a note returns to #note-<id>, which may be further down than the first few.
	afterNavigate(async () => {
		const id = location.hash.startsWith('#note-') ? location.hash.slice(6) : null;
		linkedNoteId = id;
		if (!id) return;
		await tick();
		document.getElementById(`note-${id}`)?.scrollIntoView();
	});
	const clientPath = $derived(resolve('/(app)/clients/[id]', { id: client.id }));

	/** Active stylists, plus the note's own stylist if they've since left. */
	function noteStylistOptions(note: { staffId: string | null; staffName: string | null }) {
		if (!note.staffId || stylistOptions.some((option) => option.value === note.staffId)) {
			return stylistOptions;
		}
		return [...stylistOptions, { value: note.staffId, label: note.staffName ?? '' }];
	}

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

<PageHeader title={name} back={{ href: resolve('/(app)/clients'), label: m.client_back() }}>
	{#snippet leading()}
		<Avatar {name} size="lg" />
	{/snippet}
	{#snippet actions()}
		<a class="btn btn-secondary" href={resolve('/(app)/clients/[id]/edit', { id: client.id })}>
			<Pencil class="size-4" aria-hidden="true" />
			{m.client_edit()}
		</a>
		{#if !client.archivedAt}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
			<a class="btn btn-primary" href={`${resolve('/(app)/calendar/new')}?client=${client.id}`}>
				<CalendarPlus class="size-4" aria-hidden="true" />
				{m.client_book()}
			</a>
		{/if}
	{/snippet}
</PageHeader>

<dl
	class="mb-6 grid grid-cols-2 gap-y-2 border-y border-border py-2 lg:grid-cols-4 lg:divide-x lg:divide-border"
>
	<div class="p-4 sm:px-5">
		<dt class="text-sm text-fg-muted">{m.client_summary_visits()}</dt>
		<dd class="mt-1 text-xl font-semibold">{number(data.summary.visits)}</dd>
	</div>
	<div class="p-4 sm:px-5">
		<dt class="text-sm text-fg-muted">{m.client_summary_spent()}</dt>
		<dd class="mt-1 text-xl font-semibold">{money(data.summary.spentMinor)}</dd>
	</div>
	<div class="p-4 sm:px-5">
		<dt class="text-sm text-fg-muted">{m.client_summary_last()}</dt>
		<dd class="mt-1 font-semibold">
			{data.summary.lastVisitDate
				? formatDate(data.summary.lastVisitDate, locale)
				: m.client_summary_none()}
		</dd>
	</div>
	<div class="p-4 sm:px-5">
		<dt class="text-sm text-fg-muted">{m.client_summary_next()}</dt>
		<dd class="mt-1 font-semibold">
			{#if data.summary.next}
				<a class="link" href={resolve('/(app)/calendar/[id]', { id: data.summary.next.id })}>
					{data.summary.next.when}
				</a>
				<span class="block text-sm font-normal text-fg-muted">
					{m.client_summary_with({ name: data.summary.next.staffName })}
				</span>
			{:else}
				{m.client_summary_none_booked()}
			{/if}
		</dd>
	</div>
</dl>

<div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
	<div class="space-y-6">
		{#if client.archivedAt}
			<p class="flex items-center gap-2 rounded-lg bg-muted px-4 py-3 text-sm text-fg">
				<Archive class="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
				{m.client_archived_notice()}
			</p>
		{/if}

		{#if client.allergies}
			<section
				aria-labelledby="allergies-heading"
				class="rounded-xl border border-danger/40 bg-danger-soft p-4"
			>
				<h2 id="allergies-heading" class="flex items-center gap-2 font-semibold text-danger">
					<TriangleAlert class="size-4" aria-hidden="true" />
					{m.client_allergies()}
				</h2>
				<p class="mt-1.5 text-sm whitespace-pre-wrap text-danger">{client.allergies}</p>
			</section>
		{/if}

		<section aria-labelledby="contact-heading" class="card">
			<div class="card-header">
				<h2 id="contact-heading" class="section-title">{m.client_contact()}</h2>
			</div>
			<div class="card-body space-y-3 text-sm">
				{#if client.email || client.phone}
					{#if client.email}
						<p class="flex items-center gap-2.5">
							<Mail class="size-4 text-fg-subtle" aria-hidden="true" />
							<span class="sr-only">{m.client_email()}:</span>
							<a class="link truncate" href="mailto:{client.email}">{client.email}</a>
						</p>
					{/if}
					{#if client.phone}
						<p class="flex items-center gap-2.5">
							<Phone class="size-4 text-fg-subtle" aria-hidden="true" />
							<span class="sr-only">{m.client_phone()}:</span>
							<a class="link" href="tel:{client.phone.replace(/[^\d+]/g, '')}">{client.phone}</a>
						</p>
					{/if}
				{:else}
					<p class="text-fg-muted">{m.client_no_contact()}</p>
				{/if}
				{#if client.preferences}
					<div class="border-t border-border pt-3">
						<h3 class="text-xs font-medium text-fg-muted">
							{m.client_preferences()}
						</h3>
						<p class="mt-1 whitespace-pre-wrap">{client.preferences}</p>
					</div>
				{/if}
			</div>
		</section>

		<section aria-labelledby="add-note-heading" class="card">
			<div class="card-header">
				<h2 id="add-note-heading" class="section-title">{m.note_add_title()}</h2>
			</div>
			<form
				method="POST"
				action="?/addNote"
				class="card-body space-y-4"
				use:enhance={() =>
					async ({ result, update }) => {
						await update();
						if (result.type === 'success') visitDate = today;
					}}
			>
				<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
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
	</div>

	<div class="space-y-6">
		<section aria-labelledby="history-heading" class="card overflow-hidden">
			<div class="card-header">
				<h2 id="history-heading" class="section-title">{m.history_title()}</h2>
			</div>

			{#if data.appointments.length === 0 && data.notes.length === 0}
				<p class="card-body text-sm text-fg-muted">{m.history_empty()}</p>
			{/if}

			{#if data.appointments.length > 0}
				<h3 class="sr-only">{m.history_appointments_title()}</h3>
				<div class="overflow-x-auto">
					<table class="data-table">
						<thead>
							<tr>
								<th scope="col">{m.history_when()}</th>
								<th scope="col">{m.history_services()}</th>
								<th scope="col">{m.history_price()}</th>
								<th scope="col">{m.history_paid()}</th>
								<th scope="col">{m.appointment_status()}</th>
							</tr>
						</thead>
						<tbody>
							{#each visits as appointment (appointment.id)}
								<tr id="visit-{appointment.id}">
									<td class="whitespace-nowrap">
										<a class="link" href={resolve('/(app)/calendar/[id]', { id: appointment.id })}>
											{appointment.when}
										</a>
									</td>
									<td>
										{appointment.serviceNames}
										<span class="block text-xs text-fg-muted">
											{m.staff_at_location({
												staff: appointment.staffName,
												location: appointment.locationName
											})}
										</span>
									</td>
									<td>{money(appointment.totalMinor)}</td>
									<td class="whitespace-nowrap">
										{#if appointment.paidMinor !== null && appointment.paidMethods}
											{money(appointment.paidMinor)}
											({methodList(appointment.paidMethods, locale)})
											{#if appointment.tipMinor}
												<span class="block text-xs text-fg-muted">
													{m.history_tip({ amount: money(appointment.tipMinor) })}
												</span>
											{/if}
										{/if}
									</td>
									<td><StatusBadge status={appointment.status} /></td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if visits.length < data.appointments.length}
					<div class="border-t border-border px-5 py-3">
						<button
							type="button"
							class="btn btn-secondary btn-sm"
							onclick={() => showRest('visits')}
						>
							{m.history_show_all_visits({ count: number(data.appointments.length) })}
						</button>
					</div>
				{/if}
			{/if}

			{#if data.notes.length > 0}
				<div class="border-t border-border p-5">
					<h3 class="mb-3 text-sm font-semibold">{m.history_notes_title()}</h3>
					<ul class="space-y-3">
						{#each notes as note (note.id)}
							{@const date = formatDate(note.visitDate, locale)}
							<li
								id="note-{note.id}"
								tabindex="-1"
								class="scroll-mt-6 rounded-lg border border-border bg-canvas p-4"
							>
								{#if note.id === editingId}
									{@const values = form?.editNoteId === note.id ? form.editValues : undefined}
									{@const errors = form?.editNoteId === note.id ? form.editErrors : undefined}
									<form
										method="POST"
										action="?/updateNote"
										class="space-y-4"
										aria-label={m.note_edit_named({ date })}
										use:enhance
									>
										<input type="hidden" name="id" value={note.id} />
										<div class="grid gap-4 sm:grid-cols-2">
											<Field
												label={m.note_visit_date()}
												name="visitDate"
												type="date"
												required
												value={values?.visitDate ?? note.visitDate}
												error={errors?.visitDate}
											/>
											<SelectField
												label={m.note_stylist()}
												name="staffId"
												options={noteStylistOptions(note)}
												value={values?.staffId ?? note.staffId ?? ''}
												error={errors?.staffId}
											/>
										</div>
										<TextAreaField
											label={m.note_formula()}
											name="formula"
											value={values?.formula ?? note.formula}
											error={errors?.formula}
										/>
										<TextAreaField
											label={m.note_notes()}
											name="notes"
											value={values?.notes ?? note.notes}
											error={errors?.notes}
										/>
										<div class="flex flex-wrap gap-2">
											<button type="submit" class="btn btn-primary">{m.note_save()}</button>
											<a class="btn btn-secondary" href="{clientPath}#note-{note.id}">
												{m.common_cancel()}
											</a>
										</div>
									</form>
								{:else}
									<div class="flex flex-wrap items-start justify-between gap-2">
										<h4 class="text-sm font-medium">
											{date}
											{#if note.staffName}<span class="font-normal text-fg-muted">
													{m.client_summary_with({ name: note.staffName })}
												</span>{/if}
										</h4>
										<div class="flex gap-1">
											<a
												class="btn btn-ghost btn-sm"
												href="{clientPath}?edit={note.id}#note-{note.id}"
												aria-label={m.note_edit_named({ date })}
											>
												<Pencil class="size-3.5" aria-hidden="true" />
												{m.note_edit()}
											</a>
											<form
												method="POST"
												action="?/deleteNote"
												use:enhance={async ({ cancel }) => {
													const confirmed = await ask({
														title: m.note_delete_confirm({ date }),
														message: m.note_delete_confirm_detail(),
														confirmLabel: m.note_delete(),
														danger: true
													});
													if (!confirmed) cancel();
												}}
											>
												<input type="hidden" name="id" value={note.id} />
												<button
													type="submit"
													class="btn btn-ghost btn-sm"
													aria-label={m.note_delete_named({ date })}
												>
													<Trash2 class="size-3.5" aria-hidden="true" />
													{m.note_delete()}
												</button>
											</form>
										</div>
									</div>
									{#if note.formula}
										<p class="mt-2 text-xs font-medium text-fg-muted">
											{m.note_formula()}
										</p>
										<p class="mt-0.5 font-mono text-sm whitespace-pre-wrap">{note.formula}</p>
									{/if}
									{#if note.notes}
										<p class="mt-2 text-xs font-medium text-fg-muted">
											{m.note_notes()}
										</p>
										<p class="mt-0.5 text-sm whitespace-pre-wrap">{note.notes}</p>
									{/if}
								{/if}
							</li>
						{/each}
					</ul>
					{#if notes.length < data.notes.length}
						<button
							type="button"
							class="btn btn-secondary btn-sm mt-3"
							onclick={() => showRest('notes')}
						>
							{m.history_show_all_notes({ count: number(data.notes.length) })}
						</button>
					{/if}
				</div>
			{/if}
		</section>

		{#if data.role === 'owner'}
			<section aria-labelledby="privacy-heading" class="card">
				<div class="card-header">
					<h2 id="privacy-heading" class="section-title">{m.client_privacy()}</h2>
					<Badge>{m.team_role_owner()}</Badge>
				</div>
				<div class="card-body space-y-5">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<p class="max-w-md text-sm text-fg-muted">{m.client_export_intro()}</p>
						<!-- A file download, so the browser must load it rather than the client router. -->
						<a
							class="btn btn-secondary"
							href={resolve('/(app)/clients/[id]/export', { id: client.id })}
							download
							data-sveltekit-reload
						>
							<Download class="size-4" aria-hidden="true" />
							{m.client_export()}
						</a>
					</div>
					<form
						method="POST"
						action="?/deleteClient"
						class="space-y-3 border-t border-border pt-5"
						use:enhance={() =>
							({ update }) =>
								update({ reset: false })}
					>
						<p class="text-sm text-fg-muted">{m.client_delete_intro()}</p>
						<FormMessage kind="error" message={form?.deleteError} />
						<Field
							label={m.client_delete_confirm_label({ name })}
							name="confirmName"
							autocomplete="off"
							required
						/>
						<button type="submit" class="btn btn-danger">
							<Trash2 class="size-4" aria-hidden="true" />
							{m.client_delete()}
						</button>
					</form>
				</div>
			</section>
		{/if}

		<form
			method="POST"
			action="?/setArchived"
			use:enhance={async ({ cancel }) => {
				if (client.archivedAt) return;
				const confirmed = await ask({
					title: m.client_archive_confirm({ name }),
					message: m.client_archive_confirm_detail(),
					confirmLabel: m.client_archive()
				});
				if (!confirmed) cancel();
			}}
		>
			<input type="hidden" name="archived" value={client.archivedAt ? 'false' : 'true'} />
			<button type="submit" class="btn btn-secondary">
				{#if client.archivedAt}
					<ArchiveRestore class="size-4" aria-hidden="true" />
					{m.client_unarchive()}
				{:else}
					<Archive class="size-4" aria-hidden="true" />
					{m.client_archive()}
				{/if}
			</button>
		</form>
	</div>
</div>
