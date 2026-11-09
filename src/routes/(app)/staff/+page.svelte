<script lang="ts">
	import { Contact, Pencil, UserPlus } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/ui/Badge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.staff_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader title={m.staff_title()}>
	{#snippet actions()}
		<a class="btn btn-primary" href={resolve('/(app)/staff/new')}>
			<UserPlus class="size-4" aria-hidden="true" />
			{m.staff_add()}
		</a>
	{/snippet}
</PageHeader>

<div class="card overflow-hidden">
	{#if data.staff.length === 0}
		<EmptyState icon={Contact} title={m.staff_empty_title()} description={m.staff_empty()}>
			<a class="btn btn-primary" href={resolve('/(app)/staff/new')}>{m.staff_add()}</a>
		</EmptyState>
	{:else}
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.staff_name()}</th>
						<th scope="col">{m.staff_job_title()}</th>
						<th scope="col">{m.staff_locations_column()}</th>
						<th scope="col">{m.staff_services_column()}</th>
						<th scope="col">{m.common_status()}</th>
						<th scope="col"><span class="sr-only">{m.common_actions()}</span></th>
					</tr>
				</thead>
				<tbody>
					{#each data.staff as person (person.id)}
						<tr>
							<td class={['font-medium', stylistClass(person.colorIndex)]}>
								<span class="flex items-center gap-2">
									<span class="size-2.5 shrink-0 rounded-full bg-(--stylist)" aria-hidden="true"
									></span>
									{person.name}
								</span>
							</td>
							<td class="text-fg-muted">{person.title}</td>
							<td class="text-fg-muted">
								{person.locationNames.join(', ') || m.staff_no_locations()}
							</td>
							<td>{person.serviceCount}</td>
							<td>
								{#if person.isActive}
									<Badge tone="success">{m.common_active()}</Badge>
								{:else}
									<Badge>{m.common_inactive()}</Badge>
								{/if}
							</td>
							<td class="text-right">
								<a
									class="btn btn-ghost btn-sm"
									href={resolve('/(app)/staff/[id]', { id: person.id })}
									aria-label={m.staff_edit_title({ name: person.name })}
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
	{/if}
</div>
