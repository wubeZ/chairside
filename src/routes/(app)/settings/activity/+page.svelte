<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatMoney } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const price = (minor: number) => formatMoney(minor, data.company.currency, data.company.locale);

	function describe(event: (typeof data.events)[number]): string {
		const actor = event.actorName;
		switch (event.action) {
			case 'payment_recorded':
				return m.audit_payment_recorded({ actor, amount: price(event.amountMinor) });
			case 'payment_removed':
				return m.audit_payment_removed({ actor, amount: price(event.amountMinor) });
			case 'client_exported':
				return m.audit_client_exported({ actor });
			case 'client_deleted':
				return m.audit_client_deleted({ actor });
		}
	}
</script>

<svelte:head>
	<title>{m.activity_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title">{m.activity_title()}</h1>
<p class="mt-1 mb-4 text-neutral-700">{m.activity_intro()}</p>

{#if data.events.length === 0}
	<p class="text-sm text-neutral-700">{m.activity_empty()}</p>
{:else}
	<div class="max-w-4xl overflow-x-auto">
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
						<td class="whitespace-nowrap">{event.when}</td>
						<td>
							{describe(event)}
							{#if event.action.startsWith('payment_')}
								·
								<a class="link" href={resolve('/(app)/calendar/[id]', { id: event.targetId })}>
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
