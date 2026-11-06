<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.locations_title()} - {m.app_name()}</title>
</svelte:head>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{m.locations_title()}</h1>
	<a class="btn btn-primary" href={resolve('/(app)/settings/locations/new')}>{m.locations_add()}</a>
</div>

<div class="max-w-4xl overflow-x-auto">
	<table class="data-table">
		<thead>
			<tr>
				<th scope="col">{m.location_name()}</th>
				<th scope="col">{m.location_time_zone()}</th>
				<th scope="col">{m.locations_status()}</th>
				<th scope="col">{m.locations_actions()}</th>
			</tr>
		</thead>
		<tbody>
			{#each data.allLocations as location (location.id)}
				<tr>
					<td>{location.name}</td>
					<td>{location.timeZone.replaceAll('_', ' ')}</td>
					<td>{location.isActive ? m.locations_active() : m.locations_inactive()}</td>
					<td>
						<a
							class="link"
							href={resolve('/(app)/settings/locations/[id]', { id: location.id })}
							aria-label={m.locations_edit_title({ name: location.name })}
						>
							{m.common_edit()}
						</a>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
