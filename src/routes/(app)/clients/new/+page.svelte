<script lang="ts">
	import { TriangleAlert } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import ClientForm from '#lib/components/ClientForm.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	const duplicates = $derived(form?.duplicates ?? []);
</script>

<svelte:head>
	<title>{m.clients_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.clients_new_title()}
	back={{ href: resolve('/(app)/clients'), label: m.common_cancel() }}
/>

<div class="max-w-3xl space-y-4">
	<div role="alert">
		{#if duplicates.length > 0}
			<section
				class="rounded-xl border border-border bg-warning-soft p-4"
				aria-labelledby="duplicates-heading"
			>
				<h2 id="duplicates-heading" class="flex items-center gap-2 font-semibold text-warning">
					<TriangleAlert class="size-4 shrink-0" aria-hidden="true" />
					{m.clients_duplicate_title()}
				</h2>
				<p class="mt-1 text-sm text-fg">{m.clients_duplicate_body()}</p>
				<ul class="mt-3 space-y-2">
					{#each duplicates as person (person.id)}
						<li class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
							<a
								href={resolve('/(app)/clients/[id]', { id: person.id })}
								class="font-medium text-fg underline underline-offset-2"
							>
								{person.name}
							</a>
							{#if person.email}<span class="text-fg">{person.email}</span>{/if}
							{#if person.phone}<span class="text-fg">{person.phone}</span>{/if}
							{#if person.archived}<Badge>{m.clients_archived_badge()}</Badge>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>

	<div class="card card-body">
		<ClientForm
			submitLabel={duplicates.length > 0 ? m.clients_add_anyway() : m.clients_create()}
			initial={{
				firstName: '',
				lastName: '',
				email: '',
				phone: '',
				preferences: '',
				allergies: '',
				emailReminders: true
			}}
			values={form?.values}
			errors={form?.errors}
			addAnyway={duplicates.length > 0}
		/>
	</div>
</div>
