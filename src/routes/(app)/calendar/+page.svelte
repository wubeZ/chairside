<script lang="ts">
	import { onMount } from 'svelte';
	import {
		CalendarPlus,
		ChevronLeft,
		ChevronRight,
		CircleCheck,
		Contact,
		Printer
	} from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import NowMarker from '#lib/components/ui/NowMarker.svelte';
	import { nowIndexIn } from '#lib/now-marker.ts';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const calendar = $derived(data.calendar);

	const PIXELS_PER_MINUTE = 1.25;
	const px = (minutes: number) => `${minutes * PIXELS_PER_MINUTE}px`;

	const base = resolve('/(app)/calendar');
	const newBase = resolve('/(app)/calendar/new');
	const sheetBase = resolve('/(app)/calendar/day-sheet');
	const hrefFor = (date: string, view: string) => `${base}?date=${date}&view=${view}`;

	const statusLabels: Record<string, () => string> = {
		booked: () => m.status_booked(),
		completed: () => m.status_completed(),
		cancelled: () => m.status_cancelled(),
		no_show: () => m.status_no_show()
	};

	/** Minutes since midnight at the location, updated every minute, for the current-time line. */
	let nowMinute = $state<number | null>(null);
	/** The same moment as a time, in the company's format, for the label on the "now" rule. */
	let nowLabel = $state('');

	onMount(() => {
		const update = () => {
			if (!calendar) return;
			const parts = new Intl.DateTimeFormat('en-GB', {
				timeZone: calendar.zone,
				hour: '2-digit',
				minute: '2-digit',
				hourCycle: 'h23'
			}).formatToParts(new Date());
			const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
			nowMinute = value('hour') * 60 + value('minute');
			nowLabel = new Intl.DateTimeFormat(data.company.locale, {
				timeStyle: 'short',
				timeZone: calendar.zone
			}).format(new Date());
		};
		update();
		const timer = setInterval(update, 60_000);
		return () => clearInterval(timer);
	});
</script>

<svelte:head>
	<title>{m.calendar_title()} - {m.app_name()}</title>
</svelte:head>

{#if !calendar}
	<ChooseLocation locations={data.locations} />
{:else}
	<header class="mb-5 flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="page-title">{calendar.locationName}</h1>
			<p class="mt-1 text-sm text-fg-muted">{calendar.heading}</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
			<a class="btn btn-secondary" href={`${sheetBase}?date=${calendar.date}`}>
				<Printer class="size-4" aria-hidden="true" />
				{m.calendar_day_sheet()}
			</a>
			<a class="btn btn-primary" href={`${newBase}?date=${calendar.date}`}>
				<CalendarPlus class="size-4" aria-hidden="true" />
				{m.calendar_new()}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	</header>

	<div class="mb-4 flex flex-wrap items-end gap-3 border-b border-border pb-4">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- all built from resolve -->
		<div class="flex items-center gap-1">
			<a
				class="btn btn-secondary px-2.5"
				href={hrefFor(calendar.previous, calendar.view)}
				aria-label={calendar.view === 'week'
					? m.calendar_previous_week()
					: m.calendar_previous_day()}
			>
				<ChevronLeft class="size-4" aria-hidden="true" />
			</a>
			<a class="btn btn-secondary" href={hrefFor(calendar.today, calendar.view)}>
				{m.calendar_today()}
			</a>
			<a
				class="btn btn-secondary px-2.5"
				href={hrefFor(calendar.next, calendar.view)}
				aria-label={calendar.view === 'week' ? m.calendar_next_week() : m.calendar_next_day()}
			>
				<ChevronRight class="size-4" aria-hidden="true" />
			</a>
		</div>

		<form method="GET" class="flex items-end gap-2">
			<input type="hidden" name="view" value={calendar.view} />
			<div>
				<label for="calendar-date" class="sr-only">{m.calendar_go_to_date()}</label>
				<input
					id="calendar-date"
					type="date"
					name="date"
					value={calendar.date}
					class="input w-auto"
					title={m.calendar_go_to_date()}
				/>
			</div>
			<button type="submit" class="btn btn-secondary">{m.calendar_go()}</button>
		</form>

		<nav aria-label={m.calendar_view()} class="ml-auto flex rounded-lg bg-muted p-1">
			<a
				class={[
					'btn btn-sm min-h-8',
					calendar.view === 'day' ? 'bg-surface text-fg shadow-sm' : 'btn-ghost'
				]}
				aria-current={calendar.view === 'day' ? 'page' : undefined}
				href={hrefFor(calendar.date, 'day')}
			>
				{m.calendar_view_day()}
			</a>
			<a
				class={[
					'btn btn-sm min-h-8',
					calendar.view === 'week' ? 'bg-surface text-fg shadow-sm' : 'btn-ghost'
				]}
				aria-current={calendar.view === 'week' ? 'page' : undefined}
				href={hrefFor(calendar.date, 'week')}
			>
				{m.calendar_view_week()}
			</a>
		</nav>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>

	<p class="mb-3 text-xs text-fg-muted">
		{m.calendar_time_zone_note({
			location: calendar.locationName,
			zone: calendar.zone.replaceAll('_', ' ')
		})}
	</p>

	{#if calendar.view === 'day'}
		{@const day = calendar.day}
		{@const gridHeight = day.endMinute - day.startMinute}
		{@const showNow =
			calendar.date === calendar.today &&
			nowMinute !== null &&
			nowMinute >= day.startMinute &&
			nowMinute <= day.endMinute}

		{#if day.columns.length === 0}
			<div class="card">
				<EmptyState icon={Contact} title={m.calendar_no_staff({ location: calendar.locationName })}>
					<a class="btn btn-secondary" href={resolve('/(app)/staff')}>{m.nav_staff()}</a>
				</EmptyState>
			</div>
		{:else}
			<div class="card overflow-x-auto">
				<div class="relative flex min-w-fit">
					<div class="sticky left-0 z-20 w-16 shrink-0 border-r border-border bg-surface">
						<div class="h-12 border-b border-border"></div>
						<div class="relative" style:height={px(gridHeight)} aria-hidden="true">
							{#each day.slotLabels.filter((slot) => slot.minute % 60 === 0) as slot (slot.minute)}
								<span
									class="absolute right-2 -translate-y-1/2 text-[11px] font-semibold text-fg"
									style:top={px(slot.minute - day.startMinute)}
								>
									{slot.label}
								</span>
							{/each}
						</div>
					</div>

					{#each day.columns as column (column.id)}
						<section
							class={[
								'w-48 shrink-0 border-r border-border last:border-r-0',
								stylistClass(column.colorIndex)
							]}
							aria-labelledby="column-{column.id}"
						>
							<!-- A name tab, underlined in the stylist's colour, like a column in the salon's book. -->
							<h2
								id="column-{column.id}"
								class="flex h-12 items-center gap-2 border-b-[3px] border-(--stylist) px-3 text-sm font-bold"
							>
								<span class="truncate">{column.name}</span>
								{#if column.isOff}
									<span
										class="ml-auto shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning"
									>
										{m.calendar_time_off()}
									</span>
								{/if}
							</h2>
							<!-- Outside working hours is shaded and striped, so it doesn't rely on colour alone. -->
							<div
								class="relative bg-canvas bg-[repeating-linear-gradient(135deg,transparent_0_7px,color-mix(in_oklab,var(--border)_70%,transparent)_7px_8px)]"
								style:height={px(gridHeight)}
							>
								{#if column.working && !column.isOff}
									<div
										class="absolute inset-x-0 bg-surface"
										style:top={px(column.working.start - day.startMinute)}
										style:height={px(column.working.end - column.working.start)}
									></div>
								{/if}

								{#each day.slotLabels as slot (slot.minute)}
									<!-- Out of the tab order: "New appointment" is the keyboard route to booking. -->
									<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
									<a
										tabindex="-1"
										href={`${newBase}?date=${calendar.date}&time=${slot.value}&staff=${column.id}`}
										aria-label={m.calendar_book_slot({ stylist: column.name, time: slot.label })}
										class={[
											'absolute inset-x-0 border-t transition-colors hover:bg-accent-soft/60',
											slot.minute % 60 === 0
												? 'border-border-input/40'
												: 'border-dashed border-border/70'
										]}
										style:top={px(slot.minute - day.startMinute)}
										style:height={px(day.slotMinutes)}
									></a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								{/each}

								<!-- Buffers: the time after an appointment when the stylist is still busy. -->
								{#each column.appointments.filter((card) => card.blockedEndMinute > card.endMinute) as card (card.id)}
									<div
										aria-hidden="true"
										class="pointer-events-none absolute inset-x-1 z-[5] overflow-hidden rounded-sm border border-dashed border-(--stylist) bg-[repeating-linear-gradient(135deg,transparent_0_5px,color-mix(in_oklab,var(--stylist)_18%,transparent)_5px_6px)] px-2 text-[10px] leading-4 font-medium text-fg-muted"
										style:top={`calc(${px(card.endMinute - day.startMinute)} - 1px)`}
										style:height={px(card.blockedEndMinute - card.endMinute)}
									>
										{#if card.blockedEndMinute - card.endMinute >= 15}{m.calendar_buffer()}{/if}
									</div>
								{/each}

								{#each column.appointments as card (card.id)}
									{@const short = card.endMinute - card.startMinute < 40}
									<a
										href={resolve('/(app)/calendar/[id]', { id: card.id })}
										aria-label={m.calendar_appointment_label({
											time: card.timeLabel,
											client: card.clientName,
											services: card.serviceNames
										}) + `, ${statusLabels[card.status]?.()}`}
										class={[
											'stylist-card absolute inset-x-1 z-10 overflow-hidden rounded-sm border border-l-[3px] px-2 py-1 text-xs leading-snug transition-colors hover:brightness-[0.97]',
											card.status === 'completed' && 'bg-muted text-fg-muted'
										]}
										style:top={`calc(${px(card.startMinute - day.startMinute)} + 1px)`}
										style:height={`calc(${px(card.endMinute - card.startMinute)} - 2px)`}
									>
										<span class="flex items-center gap-1 font-semibold text-fg">
											{#if card.status === 'completed'}
												<CircleCheck class="size-3 shrink-0 text-success" aria-hidden="true" />
											{/if}
											<span class="truncate">
												{#if short}<span class="mr-1.5 font-normal text-fg-muted"
														>{card.timeLabel}</span
													>{/if}{card.clientName}
											</span>
										</span>
										{#if !short}
											<span class="block truncate text-fg-muted">{card.timeLabel}</span>
											<span class="block truncate text-fg-muted">{card.serviceNames}</span>
										{/if}
									</a>
								{/each}
							</div>
						</section>
					{/each}

					{#if showNow && nowMinute !== null}
						<!-- Decorative: screen reader users have the appointment times themselves. -->
						<div
							class="pointer-events-none absolute inset-x-0 z-30 flex items-center"
							style:top={`calc(3rem + ${px(nowMinute - day.startMinute)})`}
							aria-hidden="true"
							data-now-line
						>
							<span
								class="ml-1 w-[3.75rem] shrink-0 rounded-full bg-accent py-0.5 text-center text-[10px] font-bold text-primary-fg"
								>{nowLabel}</span
							>
							<span class="h-[2px] flex-1 bg-accent"></span>
						</div>
					{/if}
				</div>
			</div>

			{#if day.offGrid.length > 0}
				<section class="card mt-6 overflow-hidden" aria-labelledby="off-grid-heading">
					<h2 id="off-grid-heading" class="section-title px-5 pt-4 pb-3">
						{m.calendar_not_on_grid()}
					</h2>
					<ul class="divide-y divide-border border-t border-border text-sm">
						{#each day.offGrid as card (card.id)}
							<li class="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
								<a class="link" href={resolve('/(app)/calendar/[id]', { id: card.id })}>
									{card.timeLabel}, {card.clientName}, {card.staffName}
								</a>
								<StatusBadge status={card.status} />
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	{:else}
		{@const week = calendar.week}
		{#if week.rows.length === 0}
			<div class="card">
				<EmptyState icon={Contact} title={m.calendar_no_staff({ location: calendar.locationName })}>
					<a class="btn btn-secondary" href={resolve('/(app)/staff')}>{m.nav_staff()}</a>
				</EmptyState>
			</div>
		{:else}
			<div class="card overflow-x-auto">
				<table class="w-full min-w-[56rem] table-fixed border-collapse text-left text-xs">
					<thead>
						<tr>
							<th
								scope="col"
								class="w-36 border-b border-border bg-muted/50 px-3 py-2.5 text-xs font-medium text-fg-muted"
							>
								{m.appointment_stylist()}
							</th>
							{#each week.days as weekDay (weekDay.date)}
								<th
									scope="col"
									class={[
										'border-b border-l border-border px-3 py-2.5 text-sm font-medium',
										weekDay.date === calendar.today
											? 'bg-accent-soft text-accent-text'
											: 'bg-muted/50'
									]}
								>
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
									<a class="hover:underline" href={hrefFor(weekDay.date, 'day')}>{weekDay.label}</a>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each week.rows as row (row.id)}
							<tr class={stylistClass(row.colorIndex)}>
								<th
									scope="row"
									class="border-b border-border px-3 py-2 align-top text-sm font-semibold"
								>
									<span class="flex items-center gap-2">
										<span class="size-2.5 shrink-0 rounded-full bg-(--stylist)" aria-hidden="true"
										></span>
										<span class="truncate">{row.name}</span>
									</span>
								</th>
								{#each row.days as cell (cell.date)}
									{@const isToday = cell.date === calendar.today && nowMinute !== null}
									{@const nowIndex = isToday ? nowIndexIn(cell.appointments, nowMinute ?? 0) : -1}
									<td
										class={[
											'h-20 border-b border-l border-border p-1.5 align-top',
											cell.date === calendar.today && 'bg-muted/40'
										]}
									>
										{#if cell.isOff}
											<p
												class="mb-1 inline-block rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning"
											>
												{m.calendar_time_off()}
											</p>
										{/if}
										<ul class="space-y-1">
											{#each cell.appointments as card, index (card.id)}
												{#if index === nowIndex}
													<li aria-hidden="true" data-now-marker><NowMarker /></li>
												{/if}
												<li>
													<a
														href={resolve('/(app)/calendar/[id]', { id: card.id })}
														class={[
															'stylist-card block rounded-sm border border-l-[3px] px-2 py-1 leading-snug hover:brightness-[0.97]',
															card.status === 'completed' && 'bg-muted text-fg-muted',
															// Already over: drop the tint. Fading the text would cost contrast.
															isToday && index < nowIndex && 'bg-surface shadow-none'
														]}
													>
														<span class="font-semibold text-fg">{card.timeLabel}</span>
														<span class="block truncate">{card.clientName}</span>
													</a>
												</li>
											{/each}
											{#if nowIndex === cell.appointments.length && nowIndex > 0}
												<li aria-hidden="true" data-now-marker><NowMarker /></li>
											{/if}
										</ul>
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/if}
{/if}
