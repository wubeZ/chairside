<script lang="ts">
	import { CalendarDays, Printer } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import ChooseLocation from '#lib/components/ChooseLocation.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusBadge from '#lib/components/ui/StatusBadge.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const sheet = $derived(data.sheet);
</script>

<svelte:head>
	<title>{m.day_sheet_title()} - {m.app_name()}</title>
</svelte:head>

{#if !sheet}
	<ChooseLocation locations={data.locations} />
{:else}
	<div class="print:hidden">
		<PageHeader
			title={m.day_sheet_title()}
			back={{
				href: `${resolve('/(app)/calendar')}?date=${sheet.date}`,
				label: m.day_sheet_back()
			}}
		>
			{#snippet actions()}
				<button type="button" class="btn btn-primary" onclick={() => window.print()}>
					<Printer class="size-4" aria-hidden="true" />
					{m.day_sheet_print()}
				</button>
			{/snippet}
		</PageHeader>
	</div>

	<article class="card card-body space-y-6 print:border-0 print:p-0 print:shadow-none">
		<header>
			<h2 class="text-lg font-semibold text-fg">{sheet.locationName}</h2>
			<p class="text-sm text-fg-muted">{sheet.heading}</p>
		</header>

		{#if sheet.stylists.length === 0}
			<EmptyState icon={CalendarDays} title={m.day_sheet_empty()} />
		{/if}

		{#each sheet.stylists as stylist (stylist.id)}
			<section aria-labelledby="stylist-{stylist.id}" class="break-inside-avoid-page">
				<h3 id="stylist-{stylist.id}" class="mb-2 font-semibold text-fg">{stylist.name}</h3>
				<div class="overflow-x-auto">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-border text-xs text-fg-muted">
							<tr>
								<th scope="col" class="py-2 pr-4 font-medium">{m.day_sheet_time()}</th>
								<th scope="col" class="py-2 pr-4 font-medium">{m.day_sheet_client()}</th>
								<th scope="col" class="py-2 pr-4 font-medium">{m.day_sheet_services()}</th>
								<th scope="col" class="py-2 font-medium">{m.day_sheet_notes()}</th>
							</tr>
						</thead>
						<tbody>
							{#each stylist.appointments as row (row.id)}
								<tr class="break-inside-avoid border-b border-border align-top">
									<td class="py-2 pr-4 whitespace-nowrap text-fg">
										{row.time}
										{#if row.status !== 'booked'}
											<div class="mt-1"><StatusBadge status={row.status} /></div>
										{/if}
									</td>
									<td class="py-2 pr-4 text-fg">
										<span class="font-medium">{row.client}</span>
										{#if row.phone}<div class="text-fg-muted">{row.phone}</div>{/if}
										{#if row.allergies}
											<div class="mt-1 font-medium text-danger">
												{m.day_sheet_allergies({ allergies: row.allergies })}
											</div>
										{/if}
									</td>
									<td class="py-2 pr-4 text-fg">{row.services}</td>
									<td class="py-2 whitespace-pre-line text-fg">{row.notes}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/each}
	</article>
{/if}
