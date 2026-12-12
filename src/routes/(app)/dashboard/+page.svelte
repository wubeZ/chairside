<script lang="ts">
	import { CalendarCheck, CalendarDays, CalendarPlus, CircleCheck } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import SetupChecklist from '#lib/components/SetupChecklist.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import NowMarker from '#lib/components/ui/NowMarker.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { firstName } from '#lib/greeting.ts';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const dashboard = $derived(data.dashboard);
	const activeLocation = $derived(
		data.locations.find((location) => location.id === data.activeLocationId)
	);
	const greetings = {
		morning: m.dashboard_good_morning,
		afternoon: m.dashboard_good_afternoon,
		evening: m.dashboard_good_evening
	};
	const number = (value: number) => new Intl.NumberFormat(data.company.locale).format(value);
	// The next visits still to start: every booked one at the first start time after "now".
	const upcoming = $derived(dashboard.today.slice(dashboard.nowIndex));
	const nextTime = $derived(upcoming.find((row) => row.status === 'booked')?.time);
	const nextIds = $derived(
		new Set(
			upcoming
				.filter((row) => row.status === 'booked' && row.time === nextTime)
				.map((row) => row.id)
		)
	);
	const columns = $derived(activeLocation ? 5 : 6);
</script>

<svelte:head>
	<title>{m.dashboard_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={greetings[data.greeting.partOfDay]({ name: firstName(data.user.name) })}
	description={m.dashboard_summary({
		date: data.greeting.date,
		place: activeLocation?.name ?? m.dashboard_all_locations(),
		booked: number(dashboard.total),
		toCome: number(dashboard.stillToCome),
		taken: formatMoney(dashboard.revenueMinor, data.company.currency, data.company.locale)
	})}
>
	{#snippet actions()}
		<a class="btn btn-secondary" href={resolve('/(app)/calendar')}>
			<CalendarDays class="size-4" aria-hidden="true" />
			{m.dashboard_view_calendar()}
		</a>
		<a class="btn btn-primary" href={resolve('/(app)/calendar/new')}>
			<CalendarPlus class="size-4" aria-hidden="true" />
			{m.calendar_new()}
		</a>
	{/snippet}
</PageHeader>

<div class="space-y-6">
	{#if data.setup}
		<SetupChecklist steps={data.setup} />
	{:else if data.setupDone}
		<section
			aria-labelledby="setup-done-heading"
			class="flex items-start gap-3 rounded-xl border border-border bg-surface p-5"
		>
			<CircleCheck class="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
			<div>
				<h2 id="setup-done-heading" class="font-medium text-fg">{m.dashboard_setup_done()}</h2>
				<p class="mt-0.5 text-sm text-fg-muted">{m.dashboard_setup_done_hint()}</p>
			</div>
		</section>
	{/if}

	<section aria-labelledby="today-heading" class="card overflow-hidden">
		<div class="card-header">
			<h2 id="today-heading" class="section-title">{m.dashboard_today()}</h2>
			<a class="text-sm font-medium text-fg-muted hover:text-fg" href={resolve('/(app)/reports')}>
				{m.dashboard_view_reports()}
			</a>
		</div>
		{#if dashboard.today.length === 0 && dashboard.comingUp.length > 0}
			<p class="card-body text-sm text-fg-muted">{m.dashboard_nothing_today()}</p>
		{:else if dashboard.today.length === 0}
			<EmptyState icon={CalendarCheck} title={m.dashboard_nothing_today()} />
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.dashboard_time()}</th>
							<th scope="col">{m.appointment_client()}</th>
							<th scope="col" class="hidden lg:table-cell">{m.dashboard_service()}</th>
							<th scope="col" class="hidden sm:table-cell">{m.appointment_stylist()}</th>
							{#if !activeLocation}
								<th scope="col" class="hidden md:table-cell">{m.dashboard_location()}</th>
							{/if}
							<th scope="col"><span class="sr-only">{m.common_status()}</span></th>
						</tr>
					</thead>
					<tbody>
						{#each dashboard.today as row, index (row.id)}
							{#if index === dashboard.nowIndex}
								<tr aria-hidden="true" class="hover:bg-transparent!">
									<td colspan={columns} class="border-b-0! py-1!">
										<NowMarker />
									</td>
								</tr>
							{/if}
							<!-- The client's name is the link, stretched over the whole row. -->
							<tr class={['relative', row.isOver && 'text-fg-muted']}>
								<td
									class={[
										'font-medium whitespace-nowrap',
										row.isOver ? 'text-fg-muted' : 'text-fg'
									]}
								>
									{row.time}
								</td>
								<td>
									<span class="flex items-center gap-3">
										<Avatar name={row.clientName} />
										<span class="min-w-0">
											<a
												class={[
													'block font-medium after:absolute after:inset-0 hover:underline',
													row.isOver ? 'text-fg-muted' : 'text-fg'
												]}
												href={resolve('/(app)/calendar/[id]', { id: row.id })}
											>
												{row.clientName}
											</a>
											<!-- On phones the stylist column is hidden, so it shows here. -->
											<span class="block text-xs text-fg-muted sm:hidden">{row.staffName}</span>
										</span>
										{#if row.hasAllergies}
											<Badge tone="danger">{m.clients_allergy_badge()}</Badge>
										{/if}
									</span>
								</td>
								<td class="hidden max-w-56 truncate text-fg-muted lg:table-cell">
									{row.serviceNames}
								</td>
								<td class="hidden text-fg-muted sm:table-cell">
									<span class={['flex items-center gap-2', stylistClass(row.staffColor)]}>
										<span class="size-2.5 shrink-0 rounded-full bg-(--stylist)" aria-hidden="true"
										></span>
										{row.staffName}
									</span>
								</td>
								{#if !activeLocation}
									<td class="hidden text-fg-muted md:table-cell">{row.locationName}</td>
								{/if}
								<td class="text-right">
									<span class="inline-flex flex-wrap justify-end gap-1.5">
										{#if row.online}
											<Badge>{m.booking_online_badge()}</Badge>
										{/if}
										{#if row.status === 'completed'}
											<StatusBadge status="completed" />
										{:else if nextIds.has(row.id)}
											<Badge tone="info">{m.dashboard_next()}</Badge>
										{/if}
									</span>
								</td>
							</tr>
						{/each}
						{#if dashboard.nowIndex === dashboard.today.length}
							<tr aria-hidden="true" class="hover:bg-transparent!">
								<td colspan={columns} class="border-b-0! py-1!">
									<NowMarker />
								</td>
							</tr>
						{/if}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	{#if dashboard.comingUp.length > 0}
		<section aria-labelledby="coming-up-heading" class="card overflow-hidden">
			<div class="card-header">
				<h2 id="coming-up-heading" class="section-title">{m.dashboard_coming_up()}</h2>
			</div>
			<ul class="divide-y divide-border">
				{#each dashboard.comingUp as row (row.id)}
					<!-- The client's name is the link, stretched over the whole row. -->
					<li class="relative flex items-center gap-4 px-5 py-3.5 hover:bg-canvas">
						<span class="w-28 shrink-0 text-sm">
							<span class="block font-medium text-fg">{row.day}</span>
							<span class="block text-fg-muted">{row.time}</span>
						</span>
						<span class="min-w-0 flex-1">
							<a
								class="block truncate font-medium text-fg after:absolute after:inset-0 hover:underline"
								href={resolve('/(app)/calendar/[id]', { id: row.id })}
							>
								{row.clientName}
							</a>
							<span class="block truncate text-sm text-fg-muted">{row.serviceNames}</span>
						</span>
						<span
							class={[
								'hidden items-center gap-2 text-sm text-fg-muted sm:flex',
								stylistClass(row.staffColor)
							]}
						>
							<span class="size-2.5 shrink-0 rounded-full bg-(--stylist)" aria-hidden="true"></span>
							{activeLocation
								? row.staffName
								: m.staff_at_location({ staff: row.staffName, location: row.locationName })}
						</span>
						{#if row.online}
							<Badge>{m.booking_online_badge()}</Badge>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
