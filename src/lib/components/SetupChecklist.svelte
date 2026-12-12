<script lang="ts">
	import { ChevronRight, CircleCheck } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import type { SetupStep } from '#lib/server/setup-progress.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { steps: { step: SetupStep; done: boolean }[] };

	let { steps }: Props = $props();

	const details: Record<SetupStep, { title: () => string; hint: () => string; href: string }> = {
		services: {
			title: () => m.setup_step_services(),
			hint: () => m.setup_step_services_hint(),
			href: resolve('/(app)/services/new')
		},
		team: {
			title: () => m.setup_step_team(),
			hint: () => m.setup_step_team_hint(),
			href: resolve('/(app)/staff')
		},
		online: {
			title: () => m.setup_step_online(),
			hint: () => m.setup_step_online_hint(),
			href: resolve('/(app)/settings/online-booking')
		},
		clients: {
			title: () => m.setup_step_clients(),
			hint: () => m.setup_step_clients_hint(),
			href: resolve('/(app)/clients/import')
		},
		booking: {
			title: () => m.setup_step_booking(),
			hint: () => m.setup_step_booking_hint(),
			href: resolve('/(app)/calendar/new')
		}
	};

	const doneCount = $derived(steps.filter((entry) => entry.done).length);
</script>

<section aria-labelledby="setup-heading" class="card overflow-hidden">
	<div class="card-header">
		<div>
			<h2 id="setup-heading" class="section-title">{m.setup_checklist_title()}</h2>
			<p class="mt-0.5 text-sm text-fg-muted">
				{m.setup_progress({ done: doneCount, total: steps.length })}
			</p>
		</div>
		<!-- Decorative: the text above gives the same count. -->
		<div class="h-1.5 w-32 overflow-hidden rounded-full bg-muted" aria-hidden="true">
			<div
				class="h-full rounded-full bg-accent transition-[width]"
				style:width={`${(doneCount / steps.length) * 100}%`}
			></div>
		</div>
	</div>
	<ol class="divide-y divide-border">
		{#each steps as { step, done }, index (step)}
			{@const detail = details[step]}
			<li>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved above -->
				<a
					href={detail.href}
					class="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-canvas"
				>
					{#if done}
						<CircleCheck class="size-6 shrink-0 text-success" aria-hidden="true" />
					{:else}
						<span
							class="flex size-6 shrink-0 items-center justify-center rounded-full border border-border-input text-xs font-semibold text-fg-muted"
							aria-hidden="true"
						>
							{index + 1}
						</span>
					{/if}
					<span class="min-w-0 flex-1">
						<span class={['block text-sm font-medium', done && 'text-fg-muted line-through']}>
							{detail.title()}
						</span>
						<span class="block text-sm text-fg-muted">{detail.hint()}</span>
					</span>
					<span class="sr-only">{done ? m.setup_done() : m.setup_to_do()}</span>
					<ChevronRight class="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</li>
		{/each}
	</ol>
</section>
