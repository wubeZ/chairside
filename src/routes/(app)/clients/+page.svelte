<script lang="ts">
	import { resolve } from '$app/paths';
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

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{m.clients_title()}</h1>
	<div class="flex flex-wrap gap-2">
		<a class="btn btn-secondary" href={resolve('/(app)/clients/import')}>{m.clients_import()}</a>
		<a class="btn btn-primary" href={resolve('/(app)/clients/new')}>{m.clients_add()}</a>
	</div>
</div>

<form method="GET" role="search" class="mb-4 flex max-w-xl flex-wrap items-end gap-2">
	{#if data.archived}
		<input type="hidden" name="archived" value="1" />
	{/if}
	<div class="min-w-48 flex-1">
		<label for="client-search" class="block text-sm font-medium text-neutral-800">
			{m.clients_search()}
		</label>
		<input
			id="client-search"
			type="search"
			name="q"
			value={data.query}
			placeholder={m.clients_search_hint()}
			class="mt-1 block min-h-10 w-full rounded-md border-neutral-400 shadow-sm focus:border-accent-700 focus:ring-accent-700"
		/>
	</div>
	<button type="submit" class="btn btn-secondary">{m.clients_search_submit()}</button>
</form>

<p class="mb-3 text-sm">
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
	<a class="link" href={listHref({ archived: !data.archived, page: 1 })}>
		{data.archived ? m.clients_show_active() : m.clients_show_archived()}
	</a>
</p>

{#if result.rows.length === 0}
	<p class="text-neutral-700">
		{data.query || data.archived ? m.clients_no_results() : m.clients_empty()}
	</p>
{:else}
	<p class="mb-2 text-sm text-neutral-700" role="status">
		{m.clients_count({ count: result.total })}
	</p>
	<div class="max-w-4xl overflow-x-auto">
		<table class="data-table">
			<thead>
				<tr>
					<th scope="col">{m.staff_name()}</th>
					<th scope="col">{m.client_email()}</th>
					<th scope="col">{m.client_phone()}</th>
					<th scope="col">{m.common_actions()}</th>
				</tr>
			</thead>
			<tbody>
				{#each result.rows as client (client.id)}
					<tr>
						<td>{fullName(client)}</td>
						<td>{client.email}</td>
						<td>{client.phone}</td>
						<td>
							<a
								class="link"
								href={resolve('/(app)/clients/[id]', { id: client.id })}
								aria-label={m.clients_view_named({ name: fullName(client) })}
							>
								{m.clients_view()}
							</a>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	{#if result.pageCount > 1}
		<nav aria-label={m.pagination_label()} class="mt-4 flex items-center gap-3 text-sm">
			{#if result.page > 1}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
				<a class="btn btn-secondary" href={listHref({ page: result.page - 1 })}>
					{m.pagination_previous()}
				</a>
			{/if}
			<span>{m.pagination_status({ page: result.page, total: result.pageCount })}</span>
			{#if result.page < result.pageCount}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve -->
				<a class="btn btn-secondary" href={listHref({ page: result.page + 1 })}>
					{m.pagination_next()}
				</a>
			{/if}
		</nav>
	{/if}
{/if}
