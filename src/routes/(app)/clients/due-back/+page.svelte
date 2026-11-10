<script lang="ts">
	import { MessageCircle, MessageSquareText, Phone, UserRoundCheck } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { formatDate } from '#lib/dates.ts';
	import { textMessageLink, whatsAppLink } from '#lib/reminder-links.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const locale = $derived(data.company.locale);
	const messageFor = (client: (typeof data.clients)[number]) =>
		m.due_back_message({ name: client.firstName, company: data.company.name });
</script>

<svelte:head>
	<title>{m.due_back_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.due_back_title()}
	description={m.due_back_intro()}
	back={{ href: resolve('/(app)/clients'), label: m.client_back() }}
/>

<div class="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
	<form method="GET" class="flex items-end gap-2">
		<div>
			<label for="due-back-weeks" class="label">{m.due_back_weeks_label()}</label>
			<select id="due-back-weeks" name="weeks" class="input mt-1.5 w-auto">
				{#each data.weekOptions as option (option)}
					<option value={option} selected={option === data.weeks}>
						{m.due_back_weeks_option({ weeks: option })}
					</option>
				{/each}
			</select>
		</div>
		<button type="submit" class="btn btn-secondary">{m.reminders_show()}</button>
	</form>
	{#if data.clients.length > 0}
		<p class="text-sm font-medium text-fg-muted" role="status">
			{m.due_back_count({ count: data.clients.length })}
		</p>
	{/if}
</div>

<div class="card overflow-hidden">
	{#if data.clients.length === 0}
		<EmptyState icon={UserRoundCheck} title={m.due_back_empty()} />
	{:else}
		<ul class="divide-y divide-border">
			{#each data.clients as client (client.id)}
				{@const message = messageFor(client)}
				{@const whatsApp = client.phone ? whatsAppLink(client.phone, message) : null}
				{@const text = client.phone ? textMessageLink(client.phone, message) : null}
				<li class="flex flex-wrap items-center gap-4 px-5 py-4">
					<Avatar name={client.name} size="md" />
					<div class="min-w-48 flex-1">
						<p class="font-medium">
							<a class="hover:underline" href={resolve('/(app)/clients/[id]', { id: client.id })}>
								{client.name}
							</a>
						</p>
						<p class="text-sm text-fg-muted">
							{m.due_back_last_visit({
								date: formatDate(client.lastVisitDate, locale),
								count: client.visits
							})}
						</p>
						{#if client.phone}
							<p class="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
								<Phone class="size-3.5" aria-hidden="true" />
								{client.phone}
							</p>
						{:else}
							<p class="mt-0.5 text-sm text-fg-muted">
								{m.reminders_no_phone()}
								<a class="link" href={resolve('/(app)/clients/[id]/edit', { id: client.id })}>
									{m.reminders_add_phone()}
								</a>
							</p>
						{/if}
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- messaging apps, and a link built from resolve -->
						{#if whatsApp}
							<a
								class="btn btn-secondary btn-sm"
								href={whatsApp}
								target="_blank"
								rel="noopener noreferrer"
								aria-label={m.due_back_whatsapp_named({ name: client.name })}
							>
								<MessageCircle class="size-4" aria-hidden="true" />
								{m.reminders_whatsapp()}
							</a>
						{/if}
						{#if text}
							<a
								class="btn btn-secondary btn-sm"
								href={text}
								aria-label={m.due_back_text_named({ name: client.name })}
							>
								<MessageSquareText class="size-4" aria-hidden="true" />
								{m.reminders_text()}
							</a>
						{/if}
						<a
							class="btn btn-primary btn-sm"
							href={`${resolve('/(app)/calendar/new')}?client=${client.id}`}
							aria-label={m.due_back_book_named({ name: client.name })}
						>
							{m.client_book()}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
