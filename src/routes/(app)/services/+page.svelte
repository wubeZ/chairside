<script lang="ts">
	import { Pencil, Plus, Scissors } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/ui/Badge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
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

<PageHeader title={m.services_title()}>
	{#snippet actions()}
		<a class="btn btn-primary" href={resolve('/(app)/services/new')}>
			<Plus class="size-4" aria-hidden="true" />
			{m.services_add()}
		</a>
	{/snippet}
</PageHeader>

{#if data.services.length === 0}
	<div class="card">
		<EmptyState icon={Scissors} title={m.services_empty_title()} description={m.services_empty()}>
			<a class="btn btn-primary" href={resolve('/(app)/services/new')}>{m.services_add()}</a>
		</EmptyState>
	</div>
{/if}

<div class="space-y-6">
	{#each categories as category (category)}
		{@const items = data.services.filter((service) => service.category === category)}
		<section class="card overflow-hidden" aria-labelledby="category-{category}">
			<div class="card-header">
				<h2 id="category-{category}" class="section-title">{category}</h2>
				<span class="text-xs font-medium text-fg-muted">
					{m.services_count({ count: items.length })}
				</span>
			</div>
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col" class="w-2/5">{m.service_name()}</th>
							<th scope="col">{m.service_duration_column()}</th>
							<th scope="col">{m.service_price_column()}</th>
							<th scope="col">{m.common_status()}</th>
							<th scope="col"><span class="sr-only">{m.common_actions()}</span></th>
						</tr>
					</thead>
					<tbody>
						{#each items as service (service.id)}
							<tr>
								<td class="font-medium">{service.name}</td>
								<td class="text-fg-muted">{duration.format(service.durationMinutes)}</td>
								<td
									>{formatMoney(service.priceMinor, data.company.currency, data.company.locale)}</td
								>
								<td>
									{#if service.isActive}
										<Badge tone="success">{m.common_active()}</Badge>
									{:else}
										<Badge>{m.common_inactive()}</Badge>
									{/if}
								</td>
								<td class="text-right">
									<a
										class="btn btn-ghost btn-sm"
										href={resolve('/(app)/services/[id]', { id: service.id })}
										aria-label={m.services_edit_title({ name: service.name })}
									>
										<Pencil class="size-3.5" aria-hidden="true" />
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
