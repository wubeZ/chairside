<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.staff_title()} - {m.app_name()}</title>
</svelte:head>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{m.staff_title()}</h1>
	<a class="btn btn-primary" href={resolve('/(app)/staff/new')}>{m.staff_add()}</a>
</div>

{#if data.staff.length === 0}
	<p class="text-neutral-700">{m.staff_empty()}</p>
{:else}
	<div class="max-w-4xl overflow-x-auto">
		<table class="data-table">
			<thead>
				<tr>
					<th scope="col">{m.staff_name()}</th>
					<th scope="col">{m.staff_job_title()}</th>
					<th scope="col">{m.staff_locations_column()}</th>
					<th scope="col">{m.staff_services_column()}</th>
					<th scope="col">{m.common_status()}</th>
					<th scope="col">{m.common_actions()}</th>
				</tr>
			</thead>
			<tbody>
				{#each data.staff as person (person.id)}
					<tr>
						<td>{person.name}</td>
						<td>{person.title}</td>
						<td>{person.locationNames.join(', ') || m.staff_no_locations()}</td>
						<td>{person.serviceCount}</td>
						<td>{person.isActive ? m.common_active() : m.common_inactive()}</td>
						<td>
							<a
								class="link"
								href={resolve('/(app)/staff/[id]', { id: person.id })}
								aria-label={m.staff_edit_title({ name: person.name })}
							>
								{m.common_edit()}
							</a>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}
