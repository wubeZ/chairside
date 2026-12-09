<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import TextAreaField from '#lib/components/TextAreaField.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';

	type ClientChoice = { id: string; name: string; detail: string; allergies: string };

	type Props = {
		action?: string;
		submitLabel: string;
		confirmLabel: string;
		currency: string;
		locale: string;
		services: { id: string; name: string; priceMinor: number; durationMinutes: number }[];
		stylists: { id: string; name: string }[];
		initial: {
			client: ClientChoice | null;
			serviceIds: string[];
			staffId: string;
			date: string;
			time: string;
			notes: string;
		};
		errors?: Record<string, string>;
		message?: string;
		warnings?: string[];
		/** Where to look up the stylist's free times; the appointment being changed is left out. */
		freeTimes?: { locationId: string; excludeId?: string };
	};

	type FreeTimeSlot = { time: string; label: string };
	type FreeTimeState =
		{ status: 'idle' | 'loading' | 'error' } | { status: 'ready'; times: FreeTimeSlot[] };

	let {
		action,
		submitLabel,
		confirmLabel,
		currency,
		locale,
		services,
		stylists,
		initial,
		errors,
		message,
		warnings,
		freeTimes
	}: Props = $props();

	let clientMode = $state<'existing' | 'new'>('existing');
	let selected = $state(untrack(() => initial.client));
	let query = $state('');
	let results = $state<ClientChoice[] | null>(null);
	let chosenServices = $state(untrack(() => [...initial.serviceIds]));
	let date = $state(untrack(() => initial.date));
	let staffId = $state(untrack(() => initial.staffId));
	let time = $state(untrack(() => initial.time));

	/** A day can have dozens of free quarter hours, so the rest wait behind "Show all". */
	const FREE_TIMES_SHOWN = 12;
	let freeState = $state<FreeTimeState>({ status: 'idle' });
	let showAllTimes = $state(false);

	// Look up the stylist's free times whenever the stylist, day or services change. A newer
	// lookup cancels an older one, so a slow answer can't replace a newer one.
	$effect(() => {
		if (!freeTimes) return;
		const day = date;
		const serviceIds = [...chosenServices];
		const search = new URLSearchParams([
			['location', freeTimes.locationId],
			['staff', staffId],
			['date', day],
			...serviceIds.map((id) => ['service', id]),
			...(freeTimes.excludeId ? [['exclude', freeTimes.excludeId]] : [])
		]).toString();
		showAllTimes = false;
		if (!staffId || !/^\d{4}-\d{2}-\d{2}$/.test(day) || serviceIds.length === 0) {
			freeState = { status: 'idle' };
			return;
		}

		freeState = { status: 'loading' };
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(`${resolve('/(app)/calendar/free-times')}?${search}`, {
					signal: controller.signal
				});
				if (!response.ok) throw new Error(`Free times: ${response.status}`);
				freeState = { status: 'ready', times: await response.json() };
			} catch {
				if (!controller.signal.aborted) freeState = { status: 'error' };
			}
		}, 150);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	const freeTimeStatus = $derived.by(() => {
		switch (freeState.status) {
			case 'idle':
				return m.appointment_free_times_hint();
			case 'loading':
				return m.appointment_free_times_loading();
			case 'error':
				return m.appointment_free_times_error();
			case 'ready':
				return freeState.times.length === 0
					? m.appointment_free_times_none()
					: m.appointment_free_times_choose();
		}
	});

	// The browser shows a date field in the device's own format, which may differ from the
	// company's. Spelling the date out underneath removes any doubt about day and month.
	const dateLabel = $derived.by(() => {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
		return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(
			new Date(`${date}T00:00:00Z`)
		);
	});

	const stylistOptions = $derived([
		{ value: '', label: m.appointment_stylist_choose() },
		...stylists.map((person) => ({ value: person.id, label: person.name }))
	]);

	const durationFormat = $derived(
		new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
	);
	const price = (minor: number) => formatMoney(minor, currency, locale);

	const chosen = $derived(services.filter((service) => chosenServices.includes(service.id)));
	const totalMinutes = $derived(chosen.reduce((sum, item) => sum + item.durationMinutes, 0));
	const totalMinor = $derived(chosen.reduce((sum, item) => sum + item.priceMinor, 0));

	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	function search() {
		clearTimeout(searchTimer);
		const text = query.trim();
		if (!text) {
			results = null;
			return;
		}
		searchTimer = setTimeout(async () => {
			const url = `${resolve('/(app)/calendar/client-search')}?q=${encodeURIComponent(text)}`;
			const response = await fetch(url);
			// A slower, older search must not replace newer results.
			if (response.ok && query.trim() === text) results = await response.json();
		}, 200);
	}

	function choose(client: ClientChoice) {
		selected = client;
		query = '';
		results = null;
	}

	/** Warnings only make sense for the values they were raised about, so edits dismiss them. */
	let showWarnings = $state(true);
	const visibleWarnings = $derived(showWarnings ? (warnings ?? []) : []);
</script>

<form
	method="POST"
	{action}
	class="space-y-6"
	oninput={() => (showWarnings = false)}
	use:enhance={() =>
		async ({ update }) => {
			await update({ reset: false });
			showWarnings = true;
		}}
>
	<FormMessage kind="error" {message} />

	<fieldset>
		<legend class="label">{m.appointment_client()}</legend>

		{#if !initial.client}
			<div class="mt-2 flex flex-wrap gap-4 text-sm">
				<label class="flex min-h-10 items-center gap-2">
					<input type="radio" name="clientMode" value="existing" bind:group={clientMode} />
					{m.appointment_client_existing()}
				</label>
				<label class="flex min-h-10 items-center gap-2">
					<input type="radio" name="clientMode" value="new" bind:group={clientMode} />
					{m.appointment_client_new()}
				</label>
			</div>
		{:else}
			<input type="hidden" name="clientMode" value="existing" />
		{/if}

		{#if clientMode === 'new'}
			<div class="mt-2 grid gap-3 sm:grid-cols-3">
				<Field
					label={m.client_first_name()}
					name="newFirstName"
					autocomplete="off"
					required
					error={errors?.newFirstName}
				/>
				<Field
					label={m.client_last_name()}
					name="newLastName"
					autocomplete="off"
					error={errors?.newLastName}
				/>
				<Field
					label={m.client_phone()}
					name="newPhone"
					type="tel"
					autocomplete="off"
					error={errors?.newPhone}
				/>
			</div>
		{:else if selected}
			<input type="hidden" name="clientId" value={selected.id} />
			<div
				class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas p-3 text-sm"
			>
				<p class="flex flex-wrap gap-x-3">
					<span>{m.appointment_client_selected({ name: selected.name })}</span>
					{#if selected.detail}<span class="text-fg-muted">{selected.detail}</span>{/if}
				</p>
				<button type="button" class="btn btn-secondary" onclick={() => (selected = null)}>
					{m.appointment_client_change()}
				</button>
			</div>
			{#if selected.allergies}
				<p class="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
					<strong>{m.client_allergies()}:</strong>
					{selected.allergies}
				</p>
			{/if}
		{:else}
			<div class="mt-2">
				<!-- Searching isn't a form field: only the chosen client's ID is submitted. -->
				<Field
					label={m.appointment_client_search()}
					name=""
					type="search"
					autocomplete="off"
					placeholder={m.appointment_client_search_hint()}
					bind:value={query}
					oninput={search}
					onkeydown={(event) => {
						if (event.key === 'Enter') event.preventDefault();
					}}
					error={errors?.clientId}
				/>
				{#if results}
					<p class="mt-1 text-sm text-fg-muted" role="status">
						{results.length === 0
							? m.appointment_client_no_results()
							: m.appointment_client_results({ count: results.length })}
					</p>
					<ul class="mt-1 space-y-1">
						{#each results as client (client.id)}
							<li>
								<button
									type="button"
									class="btn btn-secondary w-full justify-start text-left"
									aria-label={m.appointment_client_choose({ name: client.name })}
									onclick={() => choose(client)}
								>
									{client.name}
									{#if client.detail}<span class="ml-2 font-normal text-fg-muted">
											{client.detail}
										</span>{/if}
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	</fieldset>

	<fieldset>
		<legend class="label">{m.appointment_services()}</legend>
		{#if errors?.serviceIds}
			<p class="mt-1 text-sm text-danger">{errors.serviceIds}</p>
		{/if}
		<ul class="mt-2 grid gap-2 sm:grid-cols-2">
			{#each services as service (service.id)}
				<li>
					<label
						class="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 text-sm transition-colors hover:bg-muted has-checked:border-fg has-checked:bg-muted"
					>
						<input
							type="checkbox"
							name="serviceId"
							value={service.id}
							bind:group={chosenServices}
						/>
						<span>
							{service.name}
							<span class="ml-1.5 text-fg-muted">
								{durationFormat.format(service.durationMinutes)}, {price(service.priceMinor)}
							</span>
						</span>
					</label>
				</li>
			{/each}
		</ul>
		{#if chosen.length > 0}
			<p class="mt-2 text-sm font-medium" role="status">
				{m.appointment_total({
					duration: durationFormat.format(totalMinutes),
					price: price(totalMinor)
				})}
			</p>
		{/if}
	</fieldset>

	<div class="grid gap-4 sm:grid-cols-3">
		<SelectField
			label={m.appointment_stylist()}
			name="staffId"
			required
			options={stylistOptions}
			bind:value={staffId}
			error={errors?.staffId}
		/>
		<Field
			label={m.appointment_date()}
			name="date"
			type="date"
			required
			bind:value={date}
			hint={dateLabel}
			error={errors?.date}
		/>
		<Field
			label={m.appointment_time()}
			name="time"
			type="time"
			step={300}
			required
			bind:value={time}
			error={errors?.time}
		/>
	</div>

	{#if freeTimes}
		<div
			class="rounded-lg border border-border bg-canvas px-4 py-3"
			role="group"
			aria-labelledby="free-times-heading"
		>
			<p id="free-times-heading" class="text-sm font-medium text-fg">
				{m.appointment_free_times()}
			</p>
			<p class="mt-0.5 text-xs text-fg-muted" aria-live="polite">{freeTimeStatus}</p>
			{#if freeState.status === 'ready' && freeState.times.length > 0}
				{@const all = freeState.times}
				<div class="mt-2.5 flex flex-wrap gap-1.5">
					{#each showAllTimes ? all : all.slice(0, FREE_TIMES_SHOWN) as slot (slot.time)}
						<button
							type="button"
							class={['btn btn-sm', time === slot.time ? 'btn-primary' : 'btn-secondary']}
							aria-pressed={time === slot.time}
							onclick={() => (time = slot.time)}
						>
							{slot.label}
						</button>
					{/each}
					{#if !showAllTimes && all.length > FREE_TIMES_SHOWN}
						<button
							type="button"
							class="btn btn-ghost btn-sm"
							onclick={() => (showAllTimes = true)}
						>
							{m.appointment_free_times_more({ count: String(all.length) })}
						</button>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	<TextAreaField
		label={m.appointment_notes()}
		name="notes"
		rows={2}
		value={initial.notes}
		error={errors?.notes}
	/>

	{#if visibleWarnings.length > 0}
		<div role="alert" class="rounded-md border border-warning bg-warning-soft p-4 text-sm">
			<p class="font-medium text-warning">{m.appointment_warnings_title()}</p>
			<ul class="mt-1 list-disc pl-5 text-warning">
				{#each visibleWarnings as warning (warning)}
					<li>{warning}</li>
				{/each}
			</ul>
			<button type="submit" name="confirmed" value="1" class="btn btn-primary mt-3">
				{confirmLabel}
			</button>
		</div>
	{:else}
		<button type="submit" class="btn btn-primary">{submitLabel}</button>
	{/if}
</form>
