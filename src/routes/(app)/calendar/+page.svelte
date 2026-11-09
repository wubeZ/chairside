<script lang="ts">
	import { resolve } from '$app/paths';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const calendar = $derived(data.calendar);

	const PIXELS_PER_MINUTE = 1.25;
	const px = (minutes: number) => `${minutes * PIXELS_PER_MINUTE}px`;

	const base = resolve('/(app)/calendar');
	const newBase = resolve('/(app)/calendar/new');
	const hrefFor = (date: string, view: string) => `${base}?date=${date}&view=${view}`;

	const statusLabels: Record<string, () => string> = {
		booked: () => m.status_booked(),
		completed: () => m.status_completed(),
		cancelled: () => m.status_cancelled(),
		no_show: () => m.status_no_show()
	};
</script>

<svelte:head>
	<title>{m.calendar_title()} - {m.app_name()}</title>
</svelte:head>

{#if !calendar}
	<ChooseLocation locations={data.locations} />
{:else}
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<div>
			<h1 class="page-title">{calendar.locationName}</h1>
			<p class="text-fg">{calendar.heading}</p>
		</div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
		<a class="btn btn-primary" href={`${newBase}?date=${calendar.date}`}>{m.calendar_new()}</a>
	</div>

	<div class="mb-2 flex flex-wrap items-end gap-2">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- all built from resolve -->
		<a
			class="btn btn-secondary"
			href={hrefFor(calendar.previous, calendar.view)}
			aria-label={calendar.view === 'week' ? m.calendar_previous_week() : m.calendar_previous_day()}
		>
			‹
		</a>
		<a class="btn btn-secondary" href={hrefFor(calendar.today, calendar.view)}>
			{m.calendar_today()}
		</a>
		<a
			class="btn btn-secondary"
			href={hrefFor(calendar.next, calendar.view)}
			aria-label={calendar.view === 'week' ? m.calendar_next_week() : m.calendar_next_day()}
		>
			›
		</a>

		<form method="GET" class="flex items-end gap-2">
			<input type="hidden" name="view" value={calendar.view} />
			<div>
				<label for="calendar-date" class="label">
					{m.calendar_go_to_date()}
				</label>
				<input
					id="calendar-date"
					type="date"
					name="date"
					value={calendar.date}
					class="input mt-1.5"
				/>
			</div>
			<button type="submit" class="btn btn-secondary">{m.calendar_go()}</button>
		</form>

		<nav aria-label={m.calendar_view()} class="ml-auto flex gap-1">
			<a
				class={['btn', calendar.view === 'day' ? 'btn-primary' : 'btn-secondary']}
				aria-current={calendar.view === 'day' ? 'page' : undefined}
				href={hrefFor(calendar.date, 'day')}
			>
				{m.calendar_view_day()}
			</a>
			<a
				class={['btn', calendar.view === 'week' ? 'btn-primary' : 'btn-secondary']}
				aria-current={calendar.view === 'week' ? 'page' : undefined}
				href={hrefFor(calendar.date, 'week')}
			>
				{m.calendar_view_week()}
			</a>
		</nav>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>

	<p class="mb-3 text-sm text-fg-muted">
		{m.calendar_time_zone_note({
			location: calendar.locationName,
			zone: calendar.zone.replaceAll('_', ' ')
		})}
	</p>

	{#if calendar.view === 'day'}
		{@const day = calendar.day}
		{@const gridHeight = day.endMinute - day.startMinute}

		{#if day.columns.length === 0}
			<p class="text-fg-muted">{m.calendar_no_staff({ location: calendar.locationName })}</p>
			<a class="link mt-1 inline-block text-sm" href={resolve('/(app)/staff')}>{m.nav_staff()}</a>
		{:else}
			<div class="overflow-x-auto rounded-md border border-border">
				<div class="flex min-w-fit">
					<div class="sticky left-0 z-20 w-16 shrink-0 border-r border-border bg-surface">
						<div class="h-11 border-b border-border"></div>
						<div class="relative" style:height={px(gridHeight)} aria-hidden="true">
							{#each day.slotLabels.filter((slot) => slot.minute % 60 === 0) as slot (slot.minute)}
								<span
									class="absolute right-2 text-xs text-fg-muted"
									style:top={px(slot.minute - day.startMinute)}
								>
									{slot.label}
								</span>
							{/each}
						</div>
					</div>

					{#each day.columns as column (column.id)}
						<section
							class="w-44 shrink-0 border-r border-border last:border-r-0"
							aria-labelledby="column-{column.id}"
						>
							<h2
								id="column-{column.id}"
								class="flex h-11 flex-col justify-center truncate border-b border-border px-2 text-sm font-medium"
							>
								{column.name}
								{#if column.isOff}
									<span class="text-xs font-normal text-warning">{m.calendar_time_off()}</span>
								{/if}
							</h2>
							<div class="relative bg-muted" style:height={px(gridHeight)}>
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
											'absolute inset-x-0 border-t hover:bg-muted',
											slot.minute % 60 === 0 ? 'border-border' : 'border-border'
										]}
										style:top={px(slot.minute - day.startMinute)}
										style:height={px(day.slotMinutes)}
									></a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								{/each}

								{#each column.appointments as card (card.id)}
									<a
										href={resolve('/(app)/calendar/[id]', { id: card.id })}
										aria-label={m.calendar_appointment_label({
											time: card.timeLabel,
											client: card.clientName,
											services: card.serviceNames
										}) + `, ${statusLabels[card.status]?.()}`}
										class={[
											'absolute inset-x-1 z-10 overflow-hidden rounded border-l-4 px-1.5 py-0.5 text-xs leading-tight shadow-sm',
											card.status === 'completed'
												? 'border-border-input bg-muted text-fg'
												: 'border-fg bg-muted text-fg'
										]}
										style:top={px(card.startMinute - day.startMinute)}
										style:height={px(card.endMinute - card.startMinute)}
									>
										<span class="font-semibold">{card.timeLabel}</span>
										{card.clientName}
										<span class="block truncate">{card.serviceNames}</span>
									</a>
								{/each}
							</div>
						</section>
					{/each}
				</div>
			</div>

			{#if day.offGrid.length > 0}
				<section class="mt-6 max-w-3xl" aria-labelledby="off-grid-heading">
					<h2 id="off-grid-heading" class="section-title mb-2">{m.calendar_not_on_grid()}</h2>
					<ul class="space-y-1 text-sm">
						{#each day.offGrid as card (card.id)}
							<li>
								<a class="link" href={resolve('/(app)/calendar/[id]', { id: card.id })}>
									{card.timeLabel}, {card.clientName}, {card.staffName}
								</a>
								<span class="text-fg-muted"> · {statusLabels[card.status]?.()}</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	{:else}
		{@const week = calendar.week}
		{#if week.rows.length === 0}
			<p class="text-fg-muted">{m.calendar_no_staff({ location: calendar.locationName })}</p>
			<a class="link mt-1 inline-block text-sm" href={resolve('/(app)/staff')}>{m.nav_staff()}</a>
		{:else}
			<div class="overflow-x-auto rounded-md border border-border">
				<table class="w-full min-w-[56rem] table-fixed border-collapse text-left text-xs">
					<thead>
						<tr>
							<th scope="col" class="w-28 border-b border-border-input p-2 text-sm font-medium">
								{m.appointment_stylist()}
							</th>
							{#each week.days as weekDay (weekDay.date)}
								<th
									scope="col"
									class="border-b border-l border-border-input p-2 text-sm font-medium"
								>
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
									<a class="link" href={hrefFor(weekDay.date, 'day')}>{weekDay.label}</a>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each week.rows as row (row.id)}
							<tr>
								<th scope="row" class="border-b border-border p-2 align-top text-sm font-medium">
									{row.name}
								</th>
								{#each row.days as cell (cell.date)}
									<td class="h-16 border-b border-l border-border p-1 align-top">
										{#if cell.isOff}
											<p class="mb-1 text-warning">{m.calendar_time_off()}</p>
										{/if}
										<ul class="space-y-1">
											{#each cell.appointments as card (card.id)}
												<li>
													<a
														href={resolve('/(app)/calendar/[id]', { id: card.id })}
														class={[
															'block rounded border-l-4 px-1.5 py-1 leading-tight',
															card.status === 'completed'
																? 'border-border-input bg-muted text-fg'
																: 'border-fg bg-muted text-fg'
														]}
													>
														<span class="font-semibold">{card.timeLabel}</span>
														<span class="block truncate">{card.clientName}</span>
													</a>
												</li>
											{/each}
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
