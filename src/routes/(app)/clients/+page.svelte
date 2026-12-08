<script lang="ts">
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		Search,
		Upload,
		UserPlus,
		UserRoundCheck,
		Users
	} from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const result = $derived(data.result);
	const clientsPath = resolve('/(app)/clients');

	function listHref(options: { page?: number; archived?: boolean }): string {
		const entries: [string, string][] = [];
		if (data.query) entries.push(['q', data.query]);
		if (options.archived ?? data.archived) entries.push(['archived', '1']);
		if (options.page && options.page > 1) entries.push(['page', String(options.page)]);
		const text = new URLSearchParams(entries).toString();
		return text ? `${clientsPath}?${text}` : clientsPath;
	}

	const fullName = (client: { firstName: string; lastName: string }) =>
		`${client.firstName} ${client.lastName}`.trim();
</script>

<svelte:head>
	<title>{m.clients_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader title={m.clients_title()}>
	{#snippet actions()}
		<a class="btn btn-secondary" href={resolve('/(app)/clients/due-back')}>
			<UserRoundCheck class="size-4" aria-hidden="true" />
			{m.due_back_link()}
		</a>
		{#if data.role === 'owner'}
			<!-- A file download, so the browser must load it rather than the client router. -->
			<a
				class="btn btn-secondary"
				href={resolve('/(app)/clients/export.csv')}
				download
				data-sveltekit-reload
			>
				<Download class="size-4" aria-hidden="true" />
				{m.clients_export()}
			</a>
		{/if}
		<!-- Importing changes the whole company's client list, so it's for owners and admins. -->
		{#if data.role !== 'manager'}
			<a class="btn btn-secondary" href={resolve('/(app)/clients/import')}>
				<Upload class="size-4" aria-hidden="true" />
				{m.clients_import()}
			</a>
		{/if}
		<a class="btn btn-primary" href={resolve('/(app)/clients/new')}>
			<UserPlus class="size-4" aria-hidden="true" />
			{m.clients_add()}
		</a>
	{/snippet}
</PageHeader>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-end justify-between gap-3 border-b border-border p-4">
		<form method="GET" role="search" class="flex min-w-0 flex-1 flex-wrap items-end gap-2">
			{#if data.archived}
				<input type="hidden" name="archived" value="1" />
			{/if}
			<div class="max-w-md min-w-48 flex-1">
				<label for="client-search" class="label">{m.clients_search()}</label>
				<div class="relative mt-1.5">
					<Search
						class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
						aria-hidden="true"
					/>
					<input
						id="client-search"
						type="search"
						name="q"
						value={data.query}
						placeholder={m.clients_search_hint()}
						class="input pl-9"
					/>
				</div>
			</div>
			<button type="submit" class="btn btn-secondary">{m.clients_search_submit()}</button>
		</form>
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve -->
		<a
			class="text-sm font-medium text-fg-muted hover:text-fg"
			href={listHref({ archived: !data.archived, page: 1 })}
		>
			{data.archived ? m.clients_show_active() : m.clients_show_archived()}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>

	{#if result.rows.length === 0}
		{#if data.query || data.archived}
			<EmptyState icon={Search} title={m.clients_no_results()} />
		{:else}
			<EmptyState icon={Users} title={m.clients_empty_title()} description={m.clients_empty()}>
				{#if data.role !== 'manager'}
					<a class="btn btn-secondary" href={resolve('/(app)/clients/import')}>
						{m.clients_import()}
					</a>
				{/if}
				<a class="btn btn-primary" href={resolve('/(app)/clients/new')}>{m.clients_add()}</a>
			</EmptyState>
		{/if}
	{:else}
		<p class="px-4 pt-3 text-xs font-medium text-fg-muted" role="status">
			{m.clients_count({ count: result.total })}
		</p>
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.staff_name()}</th>
						<th scope="col">{m.client_email()}</th>
						<th scope="col">{m.client_phone()}</th>
						<th scope="col"><span class="sr-only">{m.common_actions()}</span></th>
					</tr>
				</thead>
				<tbody>
					{#each result.rows as client (client.id)}
						<tr>
							<td>
								<span class="flex items-center gap-3">
									<Avatar name={fullName(client)} />
									<span class="font-medium">{fullName(client)}</span>
									{#if client.allergies}
										<Badge tone="danger">{m.clients_allergy_badge()}</Badge>
									{/if}
								</span>
							</td>
							<td class="text-fg-muted">{client.email}</td>
							<td class="text-fg-muted">{client.phone}</td>
							<td class="text-right">
								<a
									class="btn btn-ghost btn-sm"
									href={resolve('/(app)/clients/[id]', { id: client.id })}
									aria-label={m.clients_view_named({ name: fullName(client) })}
								>
									{m.clients_view()}
									<ChevronRight class="size-4" aria-hidden="true" />
								</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if result.pageCount > 1}
			<nav
				aria-label={m.pagination_label()}
				class="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm"
			>
				<span class="text-fg-muted">
					{m.pagination_status({ page: result.page, total: result.pageCount })}
				</span>
				<div class="flex gap-2">
					{#if result.page > 1}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
						<a class="btn btn-secondary btn-sm" href={listHref({ page: result.page - 1 })}>
							<ChevronLeft class="size-4" aria-hidden="true" />
							{m.pagination_previous()}
						</a>
					{/if}
					{#if result.page < result.pageCount}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
						<a class="btn btn-secondary btn-sm" href={listHref({ page: result.page + 1 })}>
							{m.pagination_next()}
							<ChevronRight class="size-4" aria-hidden="true" />
						</a>
					{/if}
				</div>
			</nav>
		{/if}
	{/if}
</div>
