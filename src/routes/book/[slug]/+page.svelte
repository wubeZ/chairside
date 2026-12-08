<script lang="ts">
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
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

	const categories = $derived(
		[...new Set(data.services.map((row) => row.category))].map((category) => ({
			name: category,
			services: data.services.filter((row) => row.category === category)
		}))
	);
</script>

<svelte:head>
	<title>{m.booking_page_title({ salon: data.salonName })}</title>
</svelte:head>

<div class="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
	<header class="mb-10">
		<h1 class="text-[2rem] leading-tight font-bold tracking-[-0.02em] text-fg">{data.salonName}</h1>
		<p class="mt-1 text-pretty text-fg-muted">{m.booking_page_intro()}</p>
		{#if page.data.demo}
			<DemoNotice class="mt-4">{m.demo_booking_notice()}</DemoNotice>
		{/if}
	</header>

	<main>
		<!-- The choices are a plain GET form, so the page works without JavaScript and links can be shared. -->
		<form method="GET" class="space-y-8">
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
					<div class="flex flex-wrap gap-x-6 gap-y-2">
						<label class="flex items-center gap-2">
							<input type="radio" name="stylist" value="" checked={!choices.staffId} />
							{m.booking_anyone()}
						</label>
						{#each data.stylists as person (person.id)}
							<label class="flex items-center gap-2">
								<input
									type="radio"
									name="stylist"
									value={person.id}
									checked={person.id === choices.staffId}
								/>
								{person.name}
							</label>
						{/each}
					</div>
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
					<ul class="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
						{#each data.times as slot (slot.time)}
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
					<button type="submit" class="btn btn-primary h-12 w-full px-6 text-base sm:w-auto">
						{m.booking_confirm()}
					</button>
					<p class="text-xs text-fg-muted">{m.booking_privacy()}</p>
				</form>
			</section>
		{/if}
	</main>

	<footer class="mt-16 flex items-center gap-2 border-t border-border pt-6 text-sm text-fg-muted">
		{m.booking_powered_by()}
		<Logo size="sm" />
	</footer>
</div>
