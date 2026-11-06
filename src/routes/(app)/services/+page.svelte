<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const categories = $derived([...new Set(data.services.map((service) => service.category))]);
	const duration = $derived(
		new Intl.NumberFormat(data.company.locale, {
			style: 'unit',
			unit: 'minute',
			unitDisplay: 'short'
		})
	);
</script>

<svelte:head>
	<title>{m.services_title()} - {m.app_name()}</title>
</svelte:head>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{m.services_title()}</h1>
	<a class="btn btn-primary" href={resolve('/(app)/services/new')}>{m.services_add()}</a>
</div>

{#if data.services.length === 0}
	<p class="text-neutral-700">{m.services_empty()}</p>
{/if}

<div class="max-w-4xl space-y-6">
	{#each categories as category (category)}
		<section>
			<h2 class="section-title mb-2">{category}</h2>
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col" class="w-2/5">{m.service_name()}</th>
							<th scope="col">{m.service_duration_column()}</th>
							<th scope="col">{m.service_price_column()}</th>
							<th scope="col">{m.common_status()}</th>
							<th scope="col">{m.common_actions()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.services.filter((service) => service.category === category) as service (service.id)}
							<tr>
								<td>{service.name}</td>
								<td>{duration.format(service.durationMinutes)}</td>
								<td
									>{formatMoney(service.priceMinor, data.company.currency, data.company.locale)}</td
								>
								<td>{service.isActive ? m.common_active() : m.common_inactive()}</td>
								<td>
									<a
										class="link"
										href={resolve('/(app)/services/[id]', { id: service.id })}
										aria-label={m.services_edit_title({ name: service.name })}
									>
										{m.common_edit()}
									</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/each}
</div>
