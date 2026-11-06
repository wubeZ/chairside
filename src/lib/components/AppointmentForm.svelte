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
	};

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
		warnings
	}: Props = $props();

	let clientMode = $state<'existing' | 'new'>('existing');
	let selected = $state(untrack(() => initial.client));
	let query = $state('');
	let results = $state<ClientChoice[] | null>(null);
	let chosenServices = $state(untrack(() => [...initial.serviceIds]));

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
	class="max-w-2xl space-y-5"
	oninput={() => (showWarnings = false)}
	use:enhance={() =>
		async ({ update }) => {
			await update({ reset: false });
			showWarnings = true;
		}}
>
	<FormMessage kind="error" {message} />

	<fieldset>
		<legend class="text-sm font-medium text-neutral-800">{m.appointment_client()}</legend>

		{#if !initial.client}
			<div class="mt-2 flex flex-wrap gap-4 text-sm">
				<label class="flex min-h-10 items-center gap-2">
					<input
						type="radio"
						name="clientMode"
						value="existing"
						bind:group={clientMode}
						class="size-5 border-neutral-400 text-accent-700 focus:ring-accent-700"
					/>
					{m.appointment_client_existing()}
				</label>
				<label class="flex min-h-10 items-center gap-2">
					<input
						type="radio"
						name="clientMode"
						value="new"
						bind:group={clientMode}
						class="size-5 border-neutral-400 text-accent-700 focus:ring-accent-700"
					/>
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
				class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-300 p-3 text-sm"
			>
				<p>
					{m.appointment_client_selected({ name: selected.name })}
					{#if selected.detail}<span class="text-neutral-700"> · {selected.detail}</span>{/if}
				</p>
				<button type="button" class="btn btn-secondary" onclick={() => (selected = null)}>
					{m.appointment_client_change()}
				</button>
			</div>
			{#if selected.allergies}
				<p class="mt-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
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
					<p class="mt-1 text-sm text-neutral-700" role="status">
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
									{#if client.detail}<span class="ml-2 font-normal text-neutral-700"
											>{client.detail}</span
										>{/if}
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	</fieldset>

	<fieldset>
		<legend class="text-sm font-medium text-neutral-800">{m.appointment_services()}</legend>
		{#if errors?.serviceIds}
			<p class="mt-1 text-sm text-red-800">{errors.serviceIds}</p>
		{/if}
		<ul class="mt-1 grid gap-1 sm:grid-cols-2">
			{#each services as service (service.id)}
				<li>
					<label class="flex min-h-10 items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="serviceId"
							value={service.id}
							bind:group={chosenServices}
							class="size-5 rounded border-neutral-400 text-accent-700 focus:ring-accent-700"
						/>
						<span>
							{service.name}
							<span class="text-neutral-700">
								· {durationFormat.format(service.durationMinutes)}, {price(service.priceMinor)}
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
			value={initial.staffId}
			error={errors?.staffId}
		/>
		<Field
			label={m.appointment_date()}
			name="date"
			type="date"
			required
			value={initial.date}
			error={errors?.date}
		/>
		<Field
			label={m.appointment_time()}
			name="time"
			type="time"
			step={300}
			required
			value={initial.time}
			error={errors?.time}
		/>
	</div>

	<TextAreaField
		label={m.appointment_notes()}
		name="notes"
		rows={2}
		value={initial.notes}
		error={errors?.notes}
	/>

	{#if visibleWarnings.length > 0}
		<div role="alert" class="rounded-md border border-amber-400 bg-amber-50 p-4 text-sm">
			<p class="font-medium text-amber-950">{m.appointment_warnings_title()}</p>
			<ul class="mt-1 list-disc pl-5 text-amber-950">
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
