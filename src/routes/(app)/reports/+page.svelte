<script lang="ts">
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import RevenueChart from '#lib/components/RevenueChart.svelte';
	import StatTile from '#lib/components/StatTile.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const totals = $derived(data.report.totals);
	const money = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);
	const number = (value: number) => new Intl.NumberFormat(data.company.locale).format(value);

	const base = resolve('/(app)/reports');
	const rangeHref = (range: { from: string; to: string }) =>
		`${base}?from=${range.from}&to=${range.to}`;
</script>

<svelte:head>
	<title>{m.reports_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title">{m.reports_title()}</h1>
<p class="mt-1 mb-4 text-neutral-700">
	{#if !data.scopeName}
		{m.reports_scope_all()}
	{:else if data.locations.length > 1}
		{m.reports_scope_one({ location: data.scopeName })}
	{:else}
		{data.scopeName}
	{/if}
</p>

<div class="mb-1 flex flex-wrap items-end gap-3">
	<form method="GET" class="flex flex-wrap items-end gap-2">
		<Field label={m.reports_from()} name="from" type="date" required value={data.from} />
		<Field label={m.reports_to()} name="to" type="date" required value={data.to} />
		<button type="submit" class="btn btn-secondary">{m.reports_apply()}</button>
	</form>
	<div class="flex flex-wrap gap-2">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
		<a class="btn btn-secondary" href={rangeHref(data.presets.month)}>{m.reports_this_month()}</a>
		<a class="btn btn-secondary" href={rangeHref(data.presets.last30)}>{m.reports_last_30()}</a>
		<a class="btn btn-secondary" href={rangeHref(data.presets.year)}>{m.reports_this_year()}</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
</div>
<p class="mb-5 text-sm text-neutral-600">{m.reports_date_note()}</p>

<div class="max-w-5xl space-y-8">
	<dl class="grid grid-cols-2 gap-3 lg:grid-cols-4">
		<StatTile label={m.reports_revenue()} value={money(totals.revenueMinor)} />
		<StatTile label={m.reports_completed()} value={number(totals.completed)} />
		<StatTile label={m.reports_average()} value={money(totals.averageMinor)} />
		<StatTile
			label={m.reports_new_clients()}
			value={number(totals.newClients)}
			hint={m.reports_new_hint()}
		/>
		<StatTile label={m.reports_returning_clients()} value={number(totals.returningClients)} />
		<StatTile label={m.reports_still_booked()} value={number(totals.booked)} />
		<StatTile label={m.reports_no_shows()} value={number(totals.noShows)} />
		<StatTile label={m.reports_cancelled()} value={number(totals.cancelled)} />
	</dl>

	<section aria-labelledby="revenue-heading">
		<h2 id="revenue-heading" class="section-title mb-3">{m.reports_revenue_over_time()}</h2>
		{#if totals.revenueMinor === 0}
			<p class="text-sm text-neutral-700">{m.reports_no_revenue()}</p>
		{:else}
			<RevenueChart
				points={data.revenuePoints}
				currency={data.company.currency}
				locale={data.company.locale}
			/>
		{/if}
	</section>

	<section aria-labelledby="location-heading">
		<h2 id="location-heading" class="section-title mb-2">{m.reports_by_location()}</h2>
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.reports_location()}</th>
						<th scope="col">{m.reports_completed()}</th>
						<th scope="col">{m.reports_revenue()}</th>
					</tr>
				</thead>
				<tbody>
					{#each data.report.byLocation as row (row.id)}
						<tr>
							<td>{row.name}</td>
							<td>{number(row.completed)}</td>
							<td>{money(row.revenueMinor)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section aria-labelledby="stylist-heading">
		<h2 id="stylist-heading" class="section-title mb-2">{m.reports_by_stylist()}</h2>
		{#if data.report.byStylist.length === 0}
			<p class="text-sm text-neutral-700">{m.reports_no_data()}</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.reports_stylist()}</th>
							<th scope="col">{m.reports_completed()}</th>
							<th scope="col">{m.reports_revenue()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.report.byStylist as row (row.id)}
							<tr>
								<td>{row.name}</td>
								<td>{number(row.completed)}</td>
								<td>{money(row.revenueMinor)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<section aria-labelledby="services-heading">
		<h2 id="services-heading" class="section-title mb-2">{m.reports_top_services()}</h2>
		{#if data.report.topServices.length === 0}
			<p class="text-sm text-neutral-700">{m.reports_no_data()}</p>
		{:else}
			<p class="mb-2 text-sm text-neutral-600">{m.reports_value_hint()}</p>
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.reports_service()}</th>
							<th scope="col">{m.reports_times_performed()}</th>
							<th scope="col">{m.reports_value()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.report.topServices as row (row.id)}
							<tr>
								<td>{row.name}</td>
								<td>{number(row.performed)}</td>
								<td>{money(row.valueMinor)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
