<script lang="ts">
	import { ChevronLeft, ChevronRight, Clock, Phone } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import { BOOKING_TRAP_FIELD } from '#lib/booking-options.ts';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
	import { formatMoney } from '#lib/money.ts';
	import Logo from '#lib/components/ui/Logo.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const choices = $derived(data.choices);
	const errors = $derived(form && 'errors' in form ? form.errors : undefined);
	const values = $derived(form && 'values' in form ? form.values : undefined);
	const message = $derived(form && 'message' in form ? form.message : undefined);

	/** The current choices as a query string, with some replaced, for the day and time links. */
	function withChoice(change: Record<string, string | null>) {
		// A throwaway copy to build a link from, not reactive state.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const params = new URLSearchParams(page.url.search);
		for (const [key, value] of Object.entries(change)) {
			if (value === null) params.delete(key);
			else params.set(key, value);
		}
		return `?${params.toString()}`;
	}

	/*
	 * The services ticked so far, before the form is sent. On a phone the list is long, so a bar at
	 * the bottom keeps the count, time and price in view. Without JavaScript the bar shows what was
	 * last sent.
	 */
	let ticked = $state<string[] | null>(null);
	const selectedIds = $derived(ticked ?? choices.serviceIds);
	const selected = $derived(data.services.filter((row) => selectedIds.includes(row.id)));
	const showBar = $derived(selected.length > 0 && !data.chosen);

	function onServiceChange(event: Event & { currentTarget: HTMLInputElement }) {
		const form = event.currentTarget.form;
		if (!form) return;
		ticked = new FormData(form).getAll('service').map(String);
	}

	// Focused fields scroll clear of the bar (WCAG 2.4.11).
	$effect(() => {
		document.documentElement.classList.toggle('has-bottom-bar', showBar);
		return () => document.documentElement.classList.remove('has-bottom-bar');
	});

	const categories = $derived(
		[...new Set(data.services.map((row) => row.category))].map((category) => ({
			name: category,
			services: data.services.filter((row) => row.category === category)
		}))
	);

	// A day's times split into morning, afternoon and evening, so a long day is easier to scan.
	const TIME_GROUPS = [
		{ name: 'morning', label: () => m.booking_morning(), before: '12:00' },
		{ name: 'afternoon', label: () => m.booking_afternoon(), before: '17:00' },
		{ name: 'evening', label: () => m.booking_evening(), before: '24:00' }
	] as const;
	const timeGroups = $derived(
		TIME_GROUPS.map((group, index) => ({
			...group,
			slots: (data.times ?? []).filter(
				(slot) =>
					slot.time < group.before && (index === 0 || slot.time >= TIME_GROUPS[index - 1]!.before)
			)
		})).filter((group) => group.slots.length > 0)
	);
</script>

<svelte:head>
	<title>{m.booking_page_title({ salon: data.salonName })}</title>
</svelte:head>

<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
	<header class="mb-10">
		<h1 class="text-[2rem] leading-tight font-bold tracking-[-0.02em] text-fg">{data.salonName}</h1>
		<p class="mt-1 text-pretty text-fg-muted">{m.booking_page_intro()}</p>
		{#if data.place}
			<div class="mt-4 flex flex-wrap items-start gap-x-6 gap-y-2 text-sm">
				{#if data.place.phone}
					<a class="link inline-flex items-center gap-1.5" href="tel:{data.place.phone}">
						<Phone class="size-4" aria-hidden="true" />
						{data.place.phone}
					</a>
				{/if}
				<details class="group">
					<summary class="inline-flex cursor-pointer items-center gap-1.5 text-fg-muted">
						<Clock class="size-4" aria-hidden="true" />
						{data.locations.length > 1
							? `${m.booking_hours()}, ${data.place.name}`
							: m.booking_hours()}
					</summary>
					<dl class="mt-2 grid grid-cols-[auto_auto] gap-x-6 gap-y-1">
						{#each data.place.hours as row (row.day)}
							<dt class="text-fg-muted">{row.name}</dt>
							<dd class="text-fg">{row.hours ?? m.booking_closed_day()}</dd>
						{/each}
					</dl>
				</details>
			</div>
		{/if}
		{#if page.data.demo}
			<DemoNotice class="mt-4">{m.demo_booking_notice()}</DemoNotice>
		{/if}
		{#if data.preview}
			<!-- The same quiet notice as the demo's: this page behaves differently from the real one. -->
			<DemoNotice class="mt-4">{m.booking_preview_notice()}</DemoNotice>
		{/if}
	</header>

	<main>
		<!-- The choices are a plain GET form, so the page works without JavaScript and links can be shared. -->
		<form id="booking-choices" method="GET" class="space-y-8">
			{#if data.locations.length > 1}
				<fieldset class="space-y-3">
					<legend class="section-title">{m.booking_choose_location()}</legend>
					<ul class="space-y-2">
						{#each data.locations as place (place.id)}
							<li>
								<label class="flex items-start gap-3">
									<input
										type="radio"
										name="location"
										value={place.id}
										class="mt-0.5"
										checked={place.id === choices.locationId}
										required
									/>
									<span>
										<span class="block font-medium text-fg">{place.name}</span>
										{#if place.address}<span class="block text-sm text-fg-muted">
												{place.address}
											</span>{/if}
									</span>
								</label>
							</li>
						{/each}
					</ul>
				</fieldset>
			{:else if data.locations[0]}
				<input type="hidden" name="location" value={data.locations[0].id} />
				{#if data.locations[0].address}
					<p class="text-sm text-fg-muted">{data.locations[0].address}</p>
				{/if}
			{/if}

			<fieldset class="space-y-4">
				<legend class="section-title">{m.booking_choose_services()}</legend>
				{#if data.services.length === 0}
					<p class="text-fg-muted">{m.booking_no_services()}</p>
				{/if}
				{#each categories as category (category.name)}
					<div>
						{#if category.name}<p class="mb-2 text-sm font-medium text-fg-muted">
								{category.name}
							</p>{/if}
						<ul class="divide-y divide-border border-y border-border">
							{#each category.services as item (item.id)}
								<li>
									<label class="flex items-center gap-3 py-3">
										<input
											type="checkbox"
											name="service"
											value={item.id}
											checked={choices.serviceIds.includes(item.id)}
											onchange={onServiceChange}
										/>
										<span class="min-w-0 flex-1 font-medium text-fg">{item.name}</span>
										<span class="text-sm text-fg-muted">
											{m.booking_service_detail({
												minutes: item.durationMinutes,
												price: item.price
											})}
										</span>
									</label>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</fieldset>

			{#if choices.locationId && data.stylists.length > 0}
				<fieldset class="space-y-3">
					<legend class="section-title">{m.booking_choose_stylist()}</legend>
					<!-- Full-width rows, like the services, so each choice is easy to tap on a phone. -->
					<ul class="divide-y divide-border border-y border-border">
						<li>
							<label class="flex min-h-11 items-center gap-3 py-3">
								<input type="radio" name="stylist" value="" checked={!choices.staffId} />
								<span class="font-medium text-fg">{m.booking_anyone()}</span>
							</label>
						</li>
						{#each data.stylists as person (person.id)}
							<li>
								<label class="flex min-h-11 items-center gap-3 py-3">
									<input
										type="radio"
										name="stylist"
										value={person.id}
										checked={person.id === choices.staffId}
									/>
									<span class="font-medium text-fg">{person.name}</span>
								</label>
							</li>
						{/each}
					</ul>
				</fieldset>
			{/if}

			<div class="flex flex-wrap items-end gap-3">
				<div>
					<label for="booking-date" class="label">{m.booking_choose_day()}</label>
					<input
						id="booking-date"
						type="date"
						name="date"
						class="input mt-1.5 w-auto"
						min={choices.today}
						value={choices.date}
					/>
				</div>
				<button type="submit" class="btn btn-primary">{m.booking_show_times()}</button>
			</div>
		</form>

		{#if data.tooMany}
			<p role="alert" class="mt-8 text-danger">{m.booking_too_many()}</p>
		{/if}

		<!-- eslint-disable svelte/no-navigation-without-resolve -- links that change this page's query -->
		{#if data.times && choices.date}
			<section aria-labelledby="times-heading" class="mt-10 border-t border-border pt-8">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 id="times-heading" class="section-title">
						{m.booking_times_on({ date: choices.dateLabel ?? '' })}
					</h2>
					<nav aria-label={m.booking_other_days()} class="flex gap-1">
						{#if choices.previousDay && choices.today && choices.previousDay >= choices.today}
							<a
								class="btn btn-secondary px-2.5"
								href={withChoice({ date: choices.previousDay, time: null })}
								aria-label={m.booking_previous_day()}
							>
								<ChevronLeft class="size-4" aria-hidden="true" />
							</a>
						{/if}
						{#if choices.nextDay}
							<a
								class="btn btn-secondary px-2.5"
								href={withChoice({ date: choices.nextDay, time: null })}
								aria-label={m.booking_next_day()}
							>
								<ChevronRight class="size-4" aria-hidden="true" />
							</a>
						{/if}
					</nav>
				</div>
				{#if data.times.length === 0}
					<p class="mt-4 text-fg-muted">{m.booking_no_times()}</p>
				{:else}
					{#each timeGroups as group (group.name)}
						<div class="mt-5">
							<h3 id="times-{group.name}" class="text-sm font-medium text-fg-muted">
								{group.label()}
							</h3>
							<ul
								aria-labelledby="times-{group.name}"
								class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5"
							>
								{#each group.slots as slot (slot.time)}
									<li>
										<a
											href={withChoice({ time: slot.time })}
											aria-current={slot.time === data.chosen?.time ? 'true' : undefined}
											class={[
												'btn w-full',
												slot.time === data.chosen?.time ? 'btn-primary' : 'btn-secondary'
											]}
										>
											{slot.label}
										</a>
									</li>
								{/each}
							</ul>
						</div>
					{/each}
				{/if}
			</section>
		{/if}

		<!-- eslint-enable svelte/no-navigation-without-resolve -->

		{#if data.chosen}
			<section aria-labelledby="details-heading" class="mt-10 border-t border-border pt-8">
				<h2 id="details-heading" class="section-title">{m.booking_your_details()}</h2>
				<p class="mt-2 text-fg">
					{m.booking_summary({
						services: data.chosen.services.join(', '),
						date: choices.dateLabel ?? '',
						time: data.chosen.label,
						stylist: data.chosen.stylist ?? m.booking_first_available()
					})}
				</p>
				<p class="mt-1 text-sm text-fg-muted">
					{m.booking_summary_total({
						minutes: data.chosen.durationMinutes,
						price: data.chosen.total
					})}
				</p>

				<form
					method="POST"
					action="{page.url.search}&/book"
					use:enhance
					class="mt-6 max-w-md space-y-4"
				>
					<FormMessage kind="error" {message} />
					<div class="grid gap-4 sm:grid-cols-2">
						<Field
							label={m.client_first_name()}
							name="firstName"
							autocomplete="given-name"
							required
							value={values?.firstName ?? ''}
							error={errors?.firstName}
						/>
						<Field
							label={m.client_last_name()}
							name="lastName"
							autocomplete="family-name"
							value={values?.lastName ?? ''}
							error={errors?.lastName}
						/>
					</div>
					<Field
						label={m.client_email()}
						name="email"
						type="email"
						autocomplete="email"
						required
						value={values?.email ?? ''}
						error={errors?.email}
					/>
					<Field
						label={m.client_phone()}
						name="phone"
						type="tel"
						autocomplete="tel"
						required
						value={values?.phone ?? ''}
						error={errors?.phone}
					/>
					<div hidden aria-hidden="true">
						<label>
							{m.booking_trap_label()}
							<input type="text" name={BOOKING_TRAP_FIELD} tabindex="-1" autocomplete="off" />
						</label>
					</div>
					<button type="submit" class="btn btn-primary h-12 w-full px-6 text-base sm:w-auto">
						{m.booking_confirm()}
					</button>
					<p class="text-xs text-fg-muted">{m.booking_privacy()}</p>
				</form>
			</section>
		{/if}
		{#if showBar}
			<div
				class="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-border bg-surface px-5 py-3 shadow-lg sm:hidden"
			>
				<p class="min-w-0 text-sm font-medium text-fg">
					{m.booking_selected({
						count: selected.length,
						minutes: selected.reduce((total, row) => total + row.durationMinutes, 0),
						price: formatMoney(
							selected.reduce((total, row) => total + row.priceMinor, 0),
							data.currency,
							data.locale
						)
					})}
				</p>
				<button type="submit" form="booking-choices" class="btn btn-primary shrink-0">
					{m.booking_show_times()}
				</button>
			</div>
		{/if}
	</main>

	<footer
		class={[
			'mt-16 flex items-center gap-2 border-t border-border pt-6 text-sm text-fg-muted',
			showBar && 'mb-16 sm:mb-0'
		]}
	>
		{m.booking_powered_by()}
		<Logo size="sm" />
	</footer>
</div>
