<script lang="ts">
	import { resolve } from '$app/paths';
	import StatTile from '#lib/components/StatTile.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const dashboard = $derived(data.dashboard);
	const activeLocation = $derived(
		data.locations.find((location) => location.id === data.activeLocationId)
	);
	const number = (value: number) => new Intl.NumberFormat(data.company.locale).format(value);
</script>

<svelte:head>
	<title>{m.dashboard_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title">{m.dashboard_title()}</h1>
<p class="mt-1">{m.dashboard_welcome({ name: data.user.name })}</p>
<p class="mb-5 text-neutral-700">
	{activeLocation
		? m.dashboard_viewing_one({ location: activeLocation.name })
		: m.dashboard_viewing_all()}
</p>

<div class="max-w-4xl space-y-8">
	<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
		<StatTile
			label={m.dashboard_revenue_today()}
			value={formatMoney(dashboard.revenueMinor, data.company.currency, data.company.locale)}
		/>
		<StatTile label={m.dashboard_appointments_today()} value={number(dashboard.total)} />
		<StatTile label={m.dashboard_completed_today()} value={number(dashboard.completed)} />
		<StatTile label={m.dashboard_still_to_come()} value={number(dashboard.stillToCome)} />
	</dl>

	<section aria-labelledby="next-heading">
		<h2 id="next-heading" class="section-title mb-2">{m.dashboard_next()}</h2>
		{#if dashboard.next.length === 0}
			<p class="text-sm text-neutral-700">{m.dashboard_nothing_next()}</p>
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
								<td>
									<a class="link" href={resolve('/(app)/calendar/[id]', { id: row.id })}>
										{row.time}
									</a>
								</td>
								<td>{row.clientName}</td>
								<td>{row.staffName}</td>
								{#if !activeLocation}<td>{row.locationName}</td>{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<div class="flex flex-wrap gap-2">
		<a class="btn btn-secondary" href={resolve('/(app)/calendar')}>
			{m.dashboard_view_calendar()}
		</a>
		<a class="btn btn-secondary" href={resolve('/(app)/reports')}>{m.dashboard_view_reports()}</a>
	</div>
</div>
