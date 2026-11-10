<script lang="ts">
	import {
		Banknote,
		CalendarCheck,
		CalendarDays,
		CalendarPlus,
		CircleCheck,
		Clock
	} from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import SetupChecklist from '#lib/components/SetupChecklist.svelte';
	import StatTile from '#lib/components/StatTile.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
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
	eyebrow={data.greeting.date}
	title={greetings[data.greeting.partOfDay]({ name: firstName(data.user.name) })}
	description={activeLocation
		? m.dashboard_viewing_one({ location: activeLocation.name })
		: m.dashboard_viewing_all()}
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

	<dl class="grid grid-cols-2 gap-4 lg:grid-cols-4">
		<StatTile
			label={m.dashboard_revenue_today()}
			value={formatMoney(dashboard.revenueMinor, data.company.currency, data.company.locale)}
			icon={Banknote}
		/>
		<StatTile
			label={m.dashboard_appointments_today()}
			value={number(dashboard.total)}
			icon={CalendarCheck}
		/>
		<StatTile
			label={m.dashboard_completed_today()}
			value={number(dashboard.completed)}
			icon={CircleCheck}
		/>
		<StatTile
			label={m.dashboard_still_to_come()}
			value={number(dashboard.stillToCome)}
			icon={Clock}
		/>
	</dl>

	<section aria-labelledby="next-heading" class="card overflow-hidden">
		<div class="card-header">
			<h2 id="next-heading" class="section-title">{m.dashboard_next()}</h2>
			<a class="text-sm font-medium text-fg-muted hover:text-fg" href={resolve('/(app)/reports')}>
				{m.dashboard_view_reports()}
			</a>
		</div>
		{#if dashboard.next.length === 0}
			<EmptyState icon={CalendarCheck} title={m.dashboard_nothing_next()} />
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.dashboard_time()}</th>
							<th scope="col">{m.appointment_client()}</th>
							<th scope="col">{m.appointment_stylist()}</th>
							{#if !activeLocation}<th scope="col">{m.dashboard_location()}</th>{/if}
						</tr>
					</thead>
					<tbody>
						{#each dashboard.next as row (row.id)}
							<tr>
								<td class="font-medium">
									<a class="link" href={resolve('/(app)/calendar/[id]', { id: row.id })}>
										{row.time}
									</a>
								</td>
								<td>
									<span class="flex items-center gap-3">
										<Avatar name={row.clientName} />
										{row.clientName}
									</span>
								</td>
								<td class="text-fg-muted">{row.staffName}</td>
								{#if !activeLocation}<td class="text-fg-muted">{row.locationName}</td>{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
