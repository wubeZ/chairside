<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		CalendarPlus,
		ChevronLeft,
		ChevronRight,
		CircleCheck,
		Contact,
		Globe,
		MapPin,
		Printer,
		TriangleAlert
	} from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { snapMinute, toTime } from '#lib/calendar-drag.ts';
	import type { ShortcutAction } from '#lib/calendar-shortcuts.ts';
	import CalendarShortcuts from '#lib/components/CalendarShortcuts.svelte';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { ask } from '#lib/confirm.svelte.ts';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import NowMarker from '#lib/components/ui/NowMarker.svelte';
	import { nowIndexIn } from '#lib/now-marker.ts';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import { dismissToast, showToast } from '#lib/toast.svelte.ts';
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

	/*
	 * Dragging a booked appointment on the day view to a new time or stylist. A mouse drag starts
	 * after a few pixels, so a click still opens the appointment; a touch drag starts after a short
	 * hold, so a swipe still scrolls. Keyboard users move appointments with the edit form.
	 */
	type Drag = {
		id: string;
		duration: number;
		originMinute: number;
		originColumn: string;
		startX: number;
		startY: number;
		pointerType: string;
		minute: number;
		columnId: string;
		active: boolean;
	};
	const HOLD_MS = 350;
	let drag = $state<Drag | null>(null);
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let suppressClick = false;
	let moveForm = $state<HTMLFormElement>();
	type Move = { id: string; staffId: string; date: string; time: string; confirmed: string };
	let move = $state<Move>({ id: '', staffId: '', date: '', time: '', confirmed: '' });
	let moveError = $state<string | undefined>();
	/** Where the appointment being moved came from, so the toast can offer to put it back. */
	let origin: Move | null = null;
	let undoing = false;
	/** Only the latest move can be undone, so a new move closes the older "Undo" toast. */
	let undoToast: number | undefined;

	async function sendMove(next: Move, from: Move | null) {
		move = next;
		origin = from;
		undoing = from === null;
		await tick();
		moveForm?.requestSubmit();
	}

	function onMoved() {
		if (undoToast !== undefined) dismissToast(undoToast);
		undoToast = undefined;
		if (undoing) {
			showToast(m.calendar_move_undone());
		} else if (origin) {
			// The original place was already accepted, so putting it back skips the warnings again.
			const back = { ...origin, confirmed: '1' };
			undoToast = showToast(m.calendar_moved(), {
				label: m.calendar_undo(),
				run: () => sendMove(back, null)
			});
		}
		origin = null;
		undoing = false;
	}

	/* eslint-disable svelte/no-navigation-without-resolve -- all built from resolve */
	function onShortcut(action: Exclude<ShortcutAction, 'help'>) {
		if (!calendar) return;
		const targets = {
			new: `${newBase}?date=${calendar.date}`,
			today: hrefFor(calendar.today, calendar.view),
			previous: hrefFor(calendar.previous, calendar.view),
			next: hrefFor(calendar.next, calendar.view),
			day: hrefFor(calendar.date, 'day'),
			week: hrefFor(calendar.date, 'week')
		};
		goto(targets[action]);
	}
	/* eslint-enable svelte/no-navigation-without-resolve */

	function startDrag(
		event: PointerEvent,
		card: { id: string; status: string; startMinute: number; endMinute: number },
		columnId: string
	) {
		if (event.button !== 0 || card.status !== 'booked') return;
		drag = {
			id: card.id,
			duration: card.endMinute - card.startMinute,
			originMinute: card.startMinute,
			originColumn: columnId,
			startX: event.clientX,
			startY: event.clientY,
			pointerType: event.pointerType,
			minute: card.startMinute,
			columnId,
			active: false
		};
		if (event.pointerType === 'touch') {
			holdTimer = setTimeout(() => {
				if (drag) drag.active = true;
			}, HOLD_MS);
		}
		window.addEventListener('pointermove', onPointerMove);
		window.addEventListener('pointerup', onPointerUp);
		window.addEventListener('pointercancel', endDrag);
	}

	function onPointerMove(event: PointerEvent) {
		if (!drag || calendar?.view !== 'day') return;
		const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
		if (!drag.active) {
			// A touch that moves before the hold is a scroll; a mouse waits for a real drag.
			if (drag.pointerType === 'touch') {
				if (distance > 8) endDrag();
				return;
			}
			if (distance < 5) return;
			drag.active = true;
		}
		event.preventDefault();
		drag.minute = snapMinute(drag.originMinute, event.clientY - drag.startY, PIXELS_PER_MINUTE, {
			first: calendar.day.startMinute,
			last: calendar.day.endMinute - drag.duration
		});
		const column = document
			.elementsFromPoint(event.clientX, event.clientY)
			.map((element) => element.closest<HTMLElement>('[data-column-id]'))
			.find(Boolean);
		if (column?.dataset.columnId) drag.columnId = column.dataset.columnId;
	}

	async function onPointerUp() {
		const dropped = drag;
		endDrag();
		if (!dropped?.active) return;
		// The click that ends a drag shouldn't also open the appointment.
		suppressClick = true;
		setTimeout(() => (suppressClick = false));
		if (
			!calendar ||
			(dropped.minute === dropped.originMinute && dropped.columnId === dropped.originColumn)
		) {
			return;
		}
		const date = calendar.date;
		await sendMove(
			{
				id: dropped.id,
				staffId: dropped.columnId,
				date,
				time: toTime(dropped.minute),
				confirmed: ''
			},
			{
				id: dropped.id,
				staffId: dropped.originColumn,
				date,
				time: toTime(dropped.originMinute),
				confirmed: ''
			}
		);
	}

	function endDrag() {
		clearTimeout(holdTimer);
		window.removeEventListener('pointermove', onPointerMove);
		window.removeEventListener('pointerup', onPointerUp);
		window.removeEventListener('pointercancel', endDrag);
		drag = null;
	}

	const statusLabels: Record<string, () => string> = {
		booked: () => m.status_booked(),
		completed: () => m.status_completed(),
		cancelled: () => m.status_cancelled(),
		no_show: () => m.status_no_show()
	};

	/** Minutes since midnight as a time in the company's format, for the drop preview. */
	const formatClock = (minute: number) =>
		new Intl.DateTimeFormat(data.company.locale, { timeStyle: 'short', timeZone: 'UTC' }).format(
			Date.UTC(2026, 0, 1, Math.floor(minute / 60), minute % 60)
		);

	/** Minutes since midnight at the location, updated every minute, for the current-time line. */
	let nowMinute = $state<number | null>(null);
	/** The same moment as a time, in the company's format, for the label on the "now" rule. */
	let nowLabel = $state('');

	onMount(() => {
		// Once a touch drag has started, stop the page scrolling under the finger.
		const holdStill = (event: TouchEvent) => {
			if (drag?.active) event.preventDefault();
		};
		window.addEventListener('touchmove', holdStill, { passive: false });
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
		return () => {
			clearInterval(timer);
			window.removeEventListener('touchmove', holdStill);
			endDrag();
		};
	});
</script>

<svelte:head>
	<title>{m.calendar_title()} - {m.app_name()}</title>
</svelte:head>

{#if !calendar && data.locations.length === 0}
	<EmptyState
		icon={MapPin}
		title={m.calendar_no_locations()}
		description={m.calendar_no_locations_detail()}
	/>
{:else if !calendar}
	<ChooseLocation locations={data.locations} />
{:else}
	<header class="mb-5 flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="page-title">{calendar.locationName}</h1>
			<p class="mt-0.5 font-display text-lg font-semibold tracking-[-0.01em] text-fg-muted">
				{calendar.heading}
			</p>
		</div>
		{#if data.canEdit}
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
		{/if}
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
		<CalendarShortcuts canEdit={data.canEdit} onaction={onShortcut} />
	</div>

	<p class="mb-3 text-xs text-fg-muted">
		{m.calendar_time_zone_note({
			location: calendar.locationName,
			zone: calendar.zone.replaceAll('_', ' ')
		})}
		{#if calendar.view === 'day' && data.canEdit}{m.calendar_drag_hint()}{/if}
	</p>

	<div class="mb-3 empty:mb-0">
		<FormMessage kind="error" message={moveError} />
	</div>

	<!-- Sent when an appointment is dropped somewhere new. -->
	<form
		bind:this={moveForm}
		method="POST"
		action="?date={calendar.date}&view=day&/move"
		class="hidden"
		use:enhance={() =>
			async ({ result, update }) => {
				if (result.type === 'failure') {
					const failure = (result.data ?? {}) as {
						warnings?: string[];
						message?: string;
						errors?: Record<string, string>;
					};
					if (failure.warnings) {
						const confirmed = await ask({
							title: m.calendar_move_warning_title(),
							message: failure.warnings.join(' '),
							confirmLabel: m.calendar_move_anyway()
						});
						if (confirmed) {
							move.confirmed = '1';
							await tick();
							moveForm?.requestSubmit();
						}
						return;
					}
					moveError = failure.message ?? failure.errors?.time ?? m.appointment_invalid();
					return;
				}
				moveError = undefined;
				move.confirmed = '';
				await update();
				onMoved();
			}}
	>
		<input type="hidden" name="id" value={move.id} />
		<input type="hidden" name="staffId" value={move.staffId} />
		<input type="hidden" name="date" value={move.date} />
		<input type="hidden" name="time" value={move.time} />
		<input type="hidden" name="confirmed" value={move.confirmed} />
	</form>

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
								'min-w-48 flex-1 border-r border-border last:border-r-0',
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
								data-column-id={column.id}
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
									<!-- Stylists can't book, so for them it's only the grid line. -->
									<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
									<svelte:element
										this={data.canEdit ? 'a' : 'div'}
										tabindex={data.canEdit ? -1 : undefined}
										href={data.canEdit
											? `${newBase}?date=${calendar.date}&time=${slot.value}&staff=${column.id}`
											: undefined}
										aria-label={data.canEdit
											? m.calendar_book_slot({ stylist: column.name, time: slot.label })
											: undefined}
										class={[
											'absolute inset-x-0 border-t transition-colors',
											data.canEdit && 'hover:bg-accent-soft/60',
											slot.minute % 60 === 0
												? 'border-border-input/40'
												: 'border-dashed border-border/70'
										]}
										style:top={px(slot.minute - day.startMinute)}
										style:height={px(day.slotMinutes)}
									></svelte:element>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								{/each}

								<!-- Part-day time off. Slots under it stay clickable: booking there gives a warning. -->
								{#each column.partDayOff as off, index (index)}
									{@const top = Math.max(off.startMinute, day.startMinute)}
									{@const bottom = Math.min(off.endMinute, day.endMinute)}
									{#if bottom > top}
										<div
											class="pointer-events-none absolute inset-x-1 z-[5] overflow-hidden rounded-sm border border-dashed border-warning bg-warning-soft px-2 py-1 text-[11px] leading-4 font-medium text-warning"
											style:top={px(top - day.startMinute)}
											style:height={px(bottom - top)}
										>
											{m.calendar_time_off()}
											<span class="block font-normal">{off.label}</span>
										</div>
									{/if}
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
										draggable="false"
										onpointerdown={(event) => {
											if (data.canEdit) startDrag(event, card, column.id);
										}}
										onclick={(event) => {
											if (suppressClick) event.preventDefault();
										}}
										aria-label={m.calendar_appointment_label({
											time: card.timeLabel,
											client: card.clientName,
											services: card.serviceNames
										}) +
											`, ${statusLabels[card.status]?.()}` +
											(card.hasAllergies ? `, ${m.calendar_has_allergies()}` : '') +
											(card.online ? `, ${m.booking_online_badge()}` : '')}
										class={[
											'stylist-card absolute inset-x-1 z-10 overflow-hidden rounded-sm border px-2 py-1 text-xs leading-snug transition-colors select-none hover:brightness-[0.97]',
											card.status === 'completed' && 'bg-muted text-fg-muted',
											card.status === 'booked' && data.canEdit && 'cursor-grab',
											drag?.active && drag.id === card.id && 'opacity-40'
										]}
										style:top={`calc(${px(card.startMinute - day.startMinute)} + 1px)`}
										style:height={`calc(${px(card.endMinute - card.startMinute)} - 2px)`}
									>
										<span class="flex items-center gap-1 font-semibold text-fg">
											{#if card.status === 'completed'}
												<CircleCheck class="size-3 shrink-0 text-success" aria-hidden="true" />
											{/if}
											<span class="truncate">
												{#if short}<span class="mr-1.5 font-normal text-fg-muted">
														{card.timeLabel}
													</span>{/if}{card.clientName}
											</span>
											{#if card.hasAllergies}
												<TriangleAlert class="size-3.5 shrink-0 text-danger" aria-hidden="true" />
											{/if}
											{#if card.online}
												<Globe class="size-3 shrink-0 text-fg-muted" aria-hidden="true" />
											{/if}
										</span>
										{#if !short}
											<span class="block truncate text-fg-muted">{card.timeLabel}</span>
											<span class="block truncate text-fg-muted">{card.serviceNames}</span>
										{/if}
									</a>
								{/each}

								<!-- Where a dragged appointment would land. -->
								{#if drag?.active && drag.columnId === column.id}
									<div
										aria-hidden="true"
										class="pointer-events-none absolute inset-x-1 z-20 rounded-sm border-2 border-dashed border-accent bg-accent-soft/80 px-2 py-1 text-xs font-bold text-accent-text"
										style:top={`calc(${px(drag.minute - day.startMinute)} + 1px)`}
										style:height={`calc(${px(drag.duration)} - 2px)`}
									>
										{formatClock(drag.minute)}
									</div>
								{/if}
							</div>
						</section>
					{/each}

					{#if showNow && nowMinute !== null}
						<!-- Decorative: screen reader users have the appointment times themselves. -->
						<!-- The line runs behind the cards, so it never strikes through a client's name. -->
						<div
							class="pointer-events-none absolute inset-x-0 z-[6] h-[2px] -translate-y-1/2 bg-accent"
							style:top={`calc(3rem + ${px(nowMinute - day.startMinute)})`}
							aria-hidden="true"
							data-now-line
						></div>
						<span
							class="pointer-events-none absolute left-1 z-30 w-[3.75rem] -translate-y-1/2 rounded-full bg-accent py-0.5 text-center text-[10px] font-bold text-accent-fg"
							style:top={`calc(3rem + ${px(nowMinute - day.startMinute)})`}
							aria-hidden="true"
						>
							{nowLabel}
						</span>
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
										{#each cell.partDayOff as off, index (index)}
											<p
												class="mb-1 w-fit rounded-md bg-warning-soft px-2 py-0.5 text-[11px] leading-4 font-medium text-warning"
											>
												{m.calendar_time_off_part({ time: off.label })}
											</p>
										{/each}
										<ul class="space-y-1">
											{#each cell.appointments as card, index (card.id)}
												{#if index === nowIndex}
													<li aria-hidden="true" data-now-marker><NowMarker /></li>
												{/if}
												<li>
													<a
														href={resolve('/(app)/calendar/[id]', { id: card.id })}
														class={[
															'stylist-card block rounded-sm border px-2 py-1 leading-snug hover:brightness-[0.97]',
															card.status === 'completed' && 'bg-muted text-fg-muted',
															// Already over: drop the tint. Fading the text would cost contrast.
															isToday && index < nowIndex && 'bg-surface shadow-none'
														]}
													>
														<span class="flex items-center gap-1 font-semibold text-fg">
															{card.timeLabel}
															{#if card.online}
																<Globe class="size-3 text-fg-muted" aria-hidden="true" />
																<span class="sr-only">{m.booking_online_badge()}</span>
															{/if}
														</span>
														<span class="flex items-center gap-1">
															<span class="truncate">{card.clientName}</span>
															{#if card.hasAllergies}
																<TriangleAlert
																	class="size-3.5 shrink-0 text-danger"
																	aria-hidden="true"
																/>
																<span class="sr-only">{m.calendar_has_allergies()}</span>
															{/if}
														</span>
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
