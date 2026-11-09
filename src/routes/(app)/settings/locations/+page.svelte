<script lang="ts">
	import { MapPin, Pencil, Plus } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/ui/Badge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.locations_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader title={m.locations_title()}>
	{#snippet actions()}
		<a class="btn btn-primary" href={resolve('/(app)/settings/locations/new')}>
			<Plus class="size-4" aria-hidden="true" />
			{m.locations_add()}
		</a>
	{/snippet}
</PageHeader>

<div class="card overflow-hidden">
	<div class="overflow-x-auto">
		<table class="data-table">
			<thead>
				<tr>
					<th scope="col">{m.location_name()}</th>
					<th scope="col">{m.location_time_zone()}</th>
					<th scope="col">{m.locations_status()}</th>
					<th scope="col"><span class="sr-only">{m.locations_actions()}</span></th>
				</tr>
			</thead>
			<tbody>
				{#each data.allLocations as location (location.id)}
					<tr>
						<td>
							<span class="flex items-center gap-2 font-medium">
								<MapPin class="size-4 text-fg-subtle" aria-hidden="true" />
								{location.name}
							</span>
						</td>
						<td class="text-fg-muted">{location.timeZone.replaceAll('_', ' ')}</td>
						<td>
							{#if location.isActive}
								<Badge tone="success">{m.locations_active()}</Badge>
							{:else}
								<Badge>{m.locations_inactive()}</Badge>
							{/if}
						</td>
						<td class="text-right">
							<a
								class="btn btn-ghost btn-sm"
								href={resolve('/(app)/settings/locations/[id]', { id: location.id })}
								aria-label={m.locations_edit_title({ name: location.name })}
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
</div>
