<script lang="ts">
	import { CalendarPlus, CircleCheck, Download } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import Logo from '#lib/components/ui/Logo.svelte';
	import { ask } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const booking = $derived(data.booking);
	const cancelled = $derived(booking.status === 'cancelled');
</script>

<svelte:head>
	<title>{m.booking_done_title({ salon: data.salonName })}</title>
	<!-- The address is the only key to this booking, so it stays out of search engines. -->
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-2xl px-5 py-8 sm:px-8 sm:py-12">
	<main>
		<p class="mb-2 text-sm font-medium text-fg-muted">{data.salonName}</p>
		{#if cancelled}
			<h1 class="text-[2rem] leading-tight font-bold tracking-[-0.02em] text-fg">
				{m.booking_cancelled_title()}
			</h1>
		{:else}
			<h1
				class="flex items-center gap-3 text-[2rem] leading-tight font-bold tracking-[-0.02em] text-fg"
			>
				<CircleCheck class="size-8 shrink-0 text-success" aria-hidden="true" />
				{m.booking_done_heading()}
			</h1>
		{/if}

		<dl class="mt-8 grid gap-x-8 gap-y-4 border-y border-border py-6 sm:grid-cols-2">
			<div>
				<dt class="text-sm text-fg-muted">{m.booking_when()}</dt>
				<dd class="mt-0.5 font-semibold text-fg">{booking.date}, {booking.time}</dd>
			</div>
			<div>
				<dt class="text-sm text-fg-muted">{m.booking_with()}</dt>
				<dd class="mt-0.5 font-semibold text-fg">{booking.staffName}</dd>
			</div>
			<div>
				<dt class="text-sm text-fg-muted">{m.booking_services()}</dt>
				<dd class="mt-0.5 font-semibold text-fg">{booking.services.join(', ')}</dd>
			</div>
			<div>
				<dt class="text-sm text-fg-muted">{m.booking_where()}</dt>
				<dd class="mt-0.5 font-semibold text-fg">{booking.locationName}</dd>
				{#if booking.address}<dd class="text-sm text-fg-muted">{booking.address}</dd>{/if}
			</div>
		</dl>

		{#if !cancelled}
			{#if data.calendar}
				<section aria-labelledby="calendar-heading" class="mt-6">
					<h2 id="calendar-heading" class="text-sm font-semibold text-fg">
						{m.booking_add_calendar()}
					</h2>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- Google Calendar, and a file download -->
					<div class="mt-2 flex flex-wrap gap-2">
						<a
							class="btn btn-secondary"
							href={data.calendar.google}
							target="_blank"
							rel="noopener noreferrer"
						>
							<CalendarPlus class="size-4" aria-hidden="true" />
							{m.booking_google_calendar()}
						</a>
						<a class="btn btn-secondary" href={data.calendar.file} download="appointment.ics">
							<Download class="size-4" aria-hidden="true" />
							{m.booking_calendar_file()}
						</a>
					</div>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</section>
			{/if}

			<div class="mt-6 rounded-xl border border-border bg-surface p-5">
				<p class="font-semibold text-fg">
					{data.emailed ? m.booking_link_emailed() : m.booking_keep_link()}
				</p>
				<p class="mt-1 text-sm text-fg-muted">
					{data.emailed ? m.booking_link_emailed_detail() : m.booking_keep_link_detail()}
				</p>
			</div>

			<div class="mt-6">
				<FormMessage kind="error" message={form && 'message' in form ? form.message : undefined} />
			</div>

			{#if booking.canCancel}
				<form
					method="POST"
					action="?/cancel"
					class="mt-4"
					use:enhance={async ({ cancel }) => {
						const confirmed = await ask({
							title: m.booking_cancel_confirm(),
							message: m.booking_cancel_confirm_detail(),
							confirmLabel: m.booking_cancel(),
							dismissLabel: m.booking_keep(),
							danger: true
						});
						if (!confirmed) cancel();
					}}
				>
					<button type="submit" class="btn btn-secondary text-danger hover:text-danger">
						{m.booking_cancel()}
					</button>
				</form>
			{:else}
				<p class="mt-4 text-sm text-fg-muted">
					{m.booking_cancel_by_phone({ hours: data.cutoffHours })}
				</p>
			{/if}
		{:else}
			<p class="mt-6 text-fg-muted">{m.booking_cancelled_detail()}</p>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the salon's public booking page -->
			<a class="btn btn-primary mt-4" href={data.bookingUrl}>{m.booking_book_again()}</a>
		{/if}
	</main>

	<footer class="mt-16 flex items-center gap-2 border-t border-border pt-6 text-sm text-fg-muted">
		{m.booking_powered_by()}
		<Logo size="sm" />
	</footer>
</div>
