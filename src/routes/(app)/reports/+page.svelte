<script lang="ts">
	import { Download } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import RevenueChart from '#lib/components/RevenueChart.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const totals = $derived(data.report.totals);
	const money = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);
	const percent = (value: number) =>
		new Intl.NumberFormat(data.company.locale, {
			style: 'percent',
			maximumFractionDigits: 0
		}).format(value);
	const number = (value: number) => new Intl.NumberFormat(data.company.locale).format(value);

	const base = resolve('/(app)/reports');
	const rangeHref = (range: { from: string; to: string }) =>
		`${base}?from=${range.from}&to=${range.to}`;
	const presets = $derived([
		{ range: data.presets.month, label: m.reports_this_month() },
		{ range: data.presets.last30, label: m.reports_last_30() },
		{ range: data.presets.year, label: m.reports_this_year() }
	]);
	const isActive = (range: { from: string; to: string }) =>
		range.from === data.from && range.to === data.to;
</script>

<svelte:head>
	<title>{m.reports_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.reports_title()}
	description={!data.scopeName
		? m.reports_scope_all()
		: data.locations.length > 1
			? m.reports_scope_one({ location: data.scopeName })
			: data.scopeName}
>
	{#snippet actions()}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
		<a
			class="btn btn-secondary"
			href={`${resolve('/(app)/reports/export.csv')}?from=${data.from}&to=${data.to}&location=${data.activeLocationId}`}
			download
			data-sveltekit-reload
		>
			<Download class="size-4" aria-hidden="true" />
			{m.reports_download()}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/snippet}
</PageHeader>

<div class="mb-6 border-b border-border pb-5">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<form method="GET" class="flex flex-wrap items-end gap-2">
			<Field label={m.reports_from()} name="from" type="date" required value={data.from} />
			<Field label={m.reports_to()} name="to" type="date" required value={data.to} />
			<button type="submit" class="btn btn-primary">{m.reports_apply()}</button>
		</form>
		<nav aria-label={m.reports_presets()} class="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
			{#each presets as preset (preset.label)}
				{@const active = isActive(preset.range)}
				<a
					class={['btn btn-sm min-h-8', active ? 'bg-surface text-fg shadow-sm' : 'btn-ghost']}
					aria-current={active ? 'page' : undefined}
					href={rangeHref(preset.range)}
				>
					{preset.label}
				</a>
			{/each}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</nav>
	</div>
	<p class="mt-3 text-xs text-fg-muted">{m.reports_date_note()}</p>
</div>

<div class="space-y-6">
	<!-- Revenue leads; the counts that explain it sit beside it, the rest underneath. -->
	<dl
		class="grid grid-cols-2 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]"
	>
		<div class="col-span-2 lg:col-span-1">
			<dt class="text-sm text-fg-muted">{m.reports_revenue()}</dt>
			<dd class="mt-1 text-5xl leading-none font-bold tracking-[-0.03em]">
				{money(totals.revenueMinor)}
			</dd>
			{#if totals.tipsMinor > 0}
				<dd class="mt-2 text-sm text-fg-muted">
					{m.reports_tips_total({ amount: money(totals.tipsMinor) })}
				</dd>
			{/if}
		</div>
		<div class="lg:border-l lg:border-border lg:pl-10">
			<dt class="text-sm text-fg-muted">{m.reports_completed()}</dt>
			<dd class="mt-1 text-3xl font-bold tracking-[-0.02em]">{number(totals.completed)}</dd>
		</div>
		<div class="lg:border-l lg:border-border lg:pl-10">
			<dt class="text-sm text-fg-muted">{m.reports_average()}</dt>
			<dd class="mt-1 text-3xl font-bold tracking-[-0.02em]">{money(totals.averageMinor)}</dd>
		</div>
	</dl>

	<dl
		class="grid grid-cols-2 gap-y-4 border-y border-border py-4 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-border"
	>
		{#each [{ label: m.reports_new_clients(), value: totals.newClients, hint: m.reports_new_hint() }, { label: m.reports_returning_clients(), value: totals.returningClients }, { label: m.reports_still_booked(), value: totals.booked }, { label: m.reports_no_shows(), value: totals.noShows }, { label: m.reports_cancelled(), value: totals.cancelled }] as figure (figure.label)}
			<div class="px-0 lg:px-5 lg:first:pl-0">
				<dt class="text-sm text-fg-muted">{figure.label}</dt>
				<dd class="mt-0.5 text-xl font-bold">{number(figure.value)}</dd>
				{#if figure.hint}<dd class="mt-0.5 text-xs text-fg-muted">{figure.hint}</dd>{/if}
			</div>
		{/each}
	</dl>

	<section aria-labelledby="revenue-heading" class="card overflow-hidden">
		<h2 id="revenue-heading" class="section-title px-5 pt-4 pb-3">
			{m.reports_revenue_over_time()}
		</h2>
		{#if totals.revenueMinor === 0}
			<p class="px-5 pb-5 text-sm text-fg-muted">{m.reports_no_revenue()}</p>
		{:else}
			<div class="px-5 pb-5">
				<RevenueChart
					points={data.revenuePoints}
					currency={data.company.currency}
					locale={data.company.locale}
				/>
			</div>
		{/if}
	</section>

	<section aria-labelledby="location-heading" class="card overflow-hidden">
		<h2 id="location-heading" class="section-title px-5 pt-4 pb-3">{m.reports_by_location()}</h2>
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.reports_location()}</th>
						<th scope="col" class="num">{m.reports_completed()}</th>
						<th scope="col" class="num">{m.reports_revenue()}</th>
					</tr>
				</thead>
				<tbody>
					{#each data.report.byLocation as row (row.id)}
						<tr>
							<td>{row.name}</td>
							<td class="num">{number(row.completed)}</td>
							<td class="num">{money(row.revenueMinor)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section aria-labelledby="stylist-heading" class="card overflow-hidden">
		<h2 id="stylist-heading" class="section-title px-5 pt-4 pb-3">{m.reports_by_stylist()}</h2>
		{#if data.report.byStylist.length === 0}
			<p class="px-5 pb-5 text-sm text-fg-muted">{m.reports_no_data()}</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.reports_stylist()}</th>
							<th scope="col" class="num">{m.reports_completed()}</th>
							<th scope="col" class="num">{m.reports_average()}</th>
							<th scope="col" class="num">{m.reports_revenue()}</th>
							<th scope="col" class="num">{m.reports_share()}</th>
							<th scope="col" class="num">{m.reports_tips()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.report.byStylist as row (row.id)}
							<tr>
								<td>
									<span class={['flex items-center gap-2', stylistClass(row.colorIndex)]}>
										<span class="size-2.5 shrink-0 rounded-full bg-(--stylist)" aria-hidden="true"
										></span>
										{row.name}
									</span>
								</td>
								<td class="num">{number(row.completed)}</td>
								<td class="num">{money(row.averageMinor)}</td>
								<td class="num">{money(row.revenueMinor)}</td>
								<td class="num">
									<span
										class={[
											'inline-flex items-center justify-end gap-3',
											stylistClass(row.colorIndex)
										]}
									>
										<!-- Decorative: the percentage beside it is the value. -->
										<span
											class="hidden h-2.5 w-28 overflow-hidden rounded-full border border-border bg-muted sm:block"
											aria-hidden="true"
										>
											<span
												class="block h-full rounded-full bg-(--stylist)"
												style:width={`${row.share * 100}%`}
											></span>
										</span>
										<span class="w-10 text-right">{percent(row.share)}</span>
									</span>
								</td>
								<td class="num">{money(row.tipsMinor)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<section aria-labelledby="services-heading" class="card overflow-hidden">
		<h2 id="services-heading" class="section-title px-5 pt-4 pb-3">{m.reports_top_services()}</h2>
		{#if data.report.topServices.length === 0}
			<p class="px-5 pb-5 text-sm text-fg-muted">{m.reports_no_data()}</p>
		{:else}
			<p class="px-5 pb-3 text-sm text-fg-muted">{m.reports_value_hint()}</p>
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.reports_service()}</th>
							<th scope="col" class="num">{m.reports_times_performed()}</th>
							<th scope="col" class="num">{m.reports_value()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.report.topServices as row (row.id)}
							<tr>
								<td>{row.name}</td>
								<td class="num">{number(row.performed)}</td>
								<td class="num">{money(row.valueMinor)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
