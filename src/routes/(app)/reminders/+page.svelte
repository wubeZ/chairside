<script lang="ts">
	import { Check, MessageCircle, MessageSquareText, Phone, Undo2 } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/ui/Badge.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { textMessageLink, whatsAppLink } from '#lib/reminder-links.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// An emailed reminder counts as sent: staff only need to send the rest by hand.
	const sentCount = $derived(
		data.reminders.filter((reminder) => reminder.sent || reminder.emailed).length
	);

	const messageFor = (reminder: (typeof data.reminders)[number]) =>
		m.reminders_message({
			name: reminder.firstName,
			company: data.company.name,
			location: reminder.locationName,
			date: reminder.dateLabel,
			time: reminder.time
		});
</script>

<svelte:head>
	<title>{m.reminders_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.reminders_title()}
	description={data.emailsReminders ? m.reminders_intro_emailed() : m.reminders_intro()}
/>

<div class="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
	<form method="GET" class="flex items-end gap-2">
		<div>
			<label for="reminder-date" class="label">{m.reminders_date()}</label>
			<input
				id="reminder-date"
				type="date"
				name="date"
				value={data.date}
				class="input mt-1.5 w-auto"
			/>
		</div>
		<button type="submit" class="btn btn-secondary">{m.reminders_show()}</button>
	</form>
	{#if data.reminders.length > 0}
		<p class="text-sm font-medium text-fg-muted" role="status">
			{m.reminders_progress({ sent: sentCount, total: data.reminders.length })}
		</p>
	{/if}
</div>

<div class="card overflow-hidden">
	{#if data.reminders.length === 0}
		<EmptyState icon={MessageCircle} title={m.reminders_empty()} />
	{:else}
		<ul class="divide-y divide-border">
			{#each data.reminders as reminder (reminder.id)}
				{@const message = messageFor(reminder)}
				{@const whatsApp = reminder.phone ? whatsAppLink(reminder.phone, message) : null}
				{@const text = reminder.phone ? textMessageLink(reminder.phone, message) : null}
				<li
					class={[
						'flex flex-wrap items-center gap-4 px-5 py-4',
						(reminder.sent || reminder.emailed) && 'bg-muted/40'
					]}
				>
					<div class="w-20 shrink-0 font-semibold">{reminder.time}</div>
					<div class="min-w-48 flex-1">
						<p class="font-medium">
							<a
								class="hover:underline"
								href={resolve('/(app)/clients/[id]', { id: reminder.clientId })}
							>
								{reminder.clientName}
							</a>
						</p>
						<p class="text-sm text-fg-muted">
							{data.showLocation
								? m.staff_at_location({
										staff: reminder.staffName,
										location: reminder.locationName
									})
								: reminder.staffName}
						</p>
						{#if reminder.phone}
							<p class="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
								<Phone class="size-3.5" aria-hidden="true" />
								{reminder.phone}
							</p>
							{#if !whatsApp}
								<p class="mt-0.5 text-xs text-fg-muted">{m.reminders_needs_country_code()}</p>
							{/if}
						{:else}
							<p class="mt-0.5 text-sm text-fg-muted">
								{m.reminders_no_phone()}
								<a
									class="link"
									href={resolve('/(app)/clients/[id]/edit', { id: reminder.clientId })}
								>
									{m.reminders_add_phone()}
								</a>
							</p>
						{/if}
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- messaging apps, outside the app -->
						{#if whatsApp}
							<a
								class="btn btn-secondary btn-sm"
								href={whatsApp}
								target="_blank"
								rel="noopener noreferrer"
								aria-label={m.reminders_whatsapp_named({ name: reminder.clientName })}
							>
								<MessageCircle class="size-4" aria-hidden="true" />
								{m.reminders_whatsapp()}
							</a>
						{/if}
						{#if text}
							<a
								class="btn btn-secondary btn-sm"
								href={text}
								aria-label={m.reminders_text_named({ name: reminder.clientName })}
							>
								<MessageSquareText class="size-4" aria-hidden="true" />
								{m.reminders_text()}
							</a>
						{/if}
						<!-- eslint-enable svelte/no-navigation-without-resolve -->

						{#if reminder.emailed && !reminder.sent}
							<Badge tone="info">{m.reminders_emailed()}</Badge>
						{:else}
							<!-- The date stays in the address, so the page shows the same day after saving. -->
							<form
								method="POST"
								action="?date={data.date}&/markSent"
								use:enhance
								class="flex items-center gap-2"
							>
								<input type="hidden" name="id" value={reminder.id} />
								{#if reminder.sent}
									<Badge tone="success">{m.reminders_sent()}</Badge>
									<input type="hidden" name="sent" value="false" />
									<button
										type="submit"
										class="btn btn-ghost btn-sm"
										aria-label={m.reminders_undo_named({ name: reminder.clientName })}
									>
										<Undo2 class="size-4" aria-hidden="true" />
										{m.reminders_undo()}
									</button>
								{:else}
									<input type="hidden" name="sent" value="true" />
									<button
										type="submit"
										class="btn btn-primary btn-sm"
										aria-label={m.reminders_mark_sent_named({ name: reminder.clientName })}
									>
										<Check class="size-4" aria-hidden="true" />
										{m.reminders_mark_sent()}
									</button>
								{/if}
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
