<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CalendarDays, ChartColumn, Users } from '@lucide/svelte';
	import Logo from '#lib/components/ui/Logo.svelte';
	import { initials } from '#lib/initials.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { children: Snippet; wide?: boolean };

	let { children, wide = false }: Props = $props();

	const features = [
		{ icon: CalendarDays, text: () => m.auth_feature_calendar() },
		{ icon: Users, text: () => m.auth_feature_clients() },
		{ icon: ChartColumn, text: () => m.auth_feature_reports() }
	];

	const sampleInitials = initials(m.auth_sample_client());
</script>

<div class="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
	<!-- Decorative brand panel. It repeats nothing a screen reader user needs. -->
	<aside
		class="relative hidden flex-col justify-between overflow-hidden bg-brand-panel p-10 text-brand-panel-fg lg:flex"
		aria-hidden="true"
	>
		<!-- The chair mark, large and faint, bleeding off the bottom corner. -->
		<svg
			class="pointer-events-none absolute -right-24 -bottom-24 size-[28rem] text-brand-panel-fg/[0.045]"
			viewBox="0 0 32 32"
			fill="none"
		>
			<path
				d="M11 8.5v9.5h10.5M11 18l-1.5 5.5M21.5 18l1.5 5.5M14.5 13.5h7"
				stroke="currentColor"
				stroke-width="2.2"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		<span class="relative flex items-center gap-2.5 text-lg font-semibold">
			<svg class="size-9" viewBox="0 0 32 32" fill="none">
				<rect width="32" height="32" rx="8" fill="var(--brand-panel-fg)" />
				<path
					d="M11 8.5v9.5h10.5M11 18l-1.5 5.5M21.5 18l1.5 5.5M14.5 13.5h7"
					stroke="var(--brand-panel)"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			{m.app_name()}
		</span>
		<div class="relative max-w-md">
			<p class="text-3xl leading-tight font-semibold tracking-tight">{m.auth_headline()}</p>
			<ul class="mt-8 space-y-4">
				{#each features as feature (feature.text)}
					{@const Icon = feature.icon}
					<li class="flex items-center gap-3 opacity-90">
						<span class="flex size-9 items-center justify-center rounded-lg bg-white/10">
							<Icon class="size-5" aria-hidden="true" />
						</span>
						{feature.text()}
					</li>
				{/each}
			</ul>

			<!-- A sample of what the calendar shows, so the panel says what the app does. -->
			<div class="mt-10 max-w-xs rounded-xl bg-brand-panel-fg/10 p-4 ring-1 ring-brand-panel-fg/15">
				<p class="text-xs font-medium opacity-80">{m.auth_sample_label()}</p>
				<div class="mt-3 flex items-start gap-3">
					<span
						class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-panel-fg text-sm font-semibold text-brand-panel"
					>
						{sampleInitials}
					</span>
					<div class="min-w-0">
						<p class="font-semibold">{m.auth_sample_client()}</p>
						<p class="text-sm opacity-80">{m.auth_sample_details()}</p>
					</div>
				</div>
			</div>
		</div>
		<p class="relative text-sm opacity-70">{m.auth_footer()}</p>
	</aside>

	<div class="flex flex-col items-center justify-center bg-canvas px-4 py-12 sm:px-8">
		<header class="mb-8 lg:hidden">
			<Logo size="lg" />
		</header>
		<main class={['w-full', wide ? 'max-w-lg' : 'max-w-sm']}>
			{@render children()}
		</main>
	</div>
</div>
