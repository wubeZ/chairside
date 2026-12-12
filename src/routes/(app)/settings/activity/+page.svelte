<script lang="ts">
	import { History } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { formatMoney } from '#lib/money.ts';
	import { paymentEventText } from '#lib/payments.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const price = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);

	function describe(event: (typeof data.events)[number]): string {
		const actor = event.actorName;
		switch (event.action) {
			case 'payment_recorded':
			case 'payment_removed':
				return paymentEventText(
					{ action: event.action, actor, amount: price(event.amountMinor) },
					event.tipMinor > 0 ? price(event.tipMinor) : null
				);
			case 'client_exported':
				return m.audit_client_exported({ actor });
			case 'client_deleted':
				return m.audit_client_deleted({ actor });
			case 'clients_exported':
				return m.audit_clients_exported({ actor });
			case 'two_factor_reset':
				return m.audit_two_factor_reset({ actor, name: event.memberName });
			case 'two_factor_disabled':
				return m.audit_two_factor_disabled({ actor });
			case 'backup_codes_generated':
				return m.audit_backup_codes_generated({ actor });
		}
	}
</script>

<svelte:head>
	<title>{m.activity_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader title={m.activity_title()} description={m.activity_intro()} />

<div class="card overflow-hidden">
	{#if data.events.length === 0}
		<EmptyState icon={History} title={m.activity_empty()} />
	{:else}
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.activity_when()}</th>
						<th scope="col">{m.activity_what()}</th>
					</tr>
				</thead>
				<tbody>
					{#each data.events as event (event.id)}
						<tr>
							<td class="whitespace-nowrap text-fg-muted">{event.when}</td>
							<td>
								{describe(event)}
								{#if event.action.startsWith('payment_')}
									<a
										class="link ml-2"
										href={resolve('/(app)/calendar/[id]', { id: event.targetId })}
									>
										{m.activity_view_appointment()}
									</a>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
