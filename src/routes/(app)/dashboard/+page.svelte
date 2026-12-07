<script lang="ts">
	import { CalendarCheck, CalendarDays, CalendarPlus } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import SetupChecklist from '#lib/components/SetupChecklist.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import NowMarker from '#lib/components/ui/NowMarker.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { firstName } from '#lib/greeting.ts';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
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
	{/if}

	<section aria-labelledby="today-heading" class="card overflow-hidden">
		<div class="card-header">
			<h2 id="today-heading" class="section-title">{m.dashboard_today()}</h2>
			<a class="text-sm font-medium text-fg-muted hover:text-fg" href={resolve('/(app)/reports')}>
				{m.dashboard_view_reports()}
			</a>
		</div>
		{#if dashboard.today.length === 0}
			<EmptyState icon={CalendarCheck} title={m.dashboard_nothing_today()} />
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.dashboard_time()}</th>
							<th scope="col">{m.appointment_client()}</th>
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
									<td colspan={activeLocation ? 4 : 5} class="border-b-0! py-1!">
										<NowMarker />
									</td>
								</tr>
							{/if}
							<tr class={row.isOver ? 'text-fg-muted' : undefined}>
								<td class="font-medium whitespace-nowrap">
									<a class="link" href={resolve('/(app)/calendar/[id]', { id: row.id })}>
										{row.time}
									</a>
								</td>
								<td>
									<span class="flex items-center gap-3">
										<Avatar name={row.clientName} />
										<span class="min-w-0">
											<span class={['block', row.isOver ? 'text-fg-muted' : 'text-fg']}>
												{row.clientName}
											</span>
											<!-- On phones the stylist column is hidden, so it shows here. -->
											<span class="block text-xs text-fg-muted sm:hidden">{row.staffName}</span>
										</span>
									</span>
								</td>
								<td class="hidden text-fg-muted sm:table-cell">{row.staffName}</td>
								{#if !activeLocation}
									<td class="hidden text-fg-muted md:table-cell">{row.locationName}</td>
								{/if}
								<td class="text-right">
									{#if row.status === 'completed'}<StatusBadge status="completed" />{/if}
								</td>
							</tr>
						{/each}
						{#if dashboard.nowIndex === dashboard.today.length}
							<tr aria-hidden="true" class="hover:bg-transparent!">
								<td colspan={activeLocation ? 4 : 5} class="border-b-0! py-1!">
									<NowMarker />
								</td>
							</tr>
						{/if}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
