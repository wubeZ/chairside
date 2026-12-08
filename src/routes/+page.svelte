<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Logo from '#lib/components/ui/Logo.svelte';
	import ThemeToggle from '#lib/components/ui/ThemeToggle.svelte';
	import { stylistClass } from '#lib/stylist-colors.ts';
	import { m } from '#lib/paraglide/messages.js';

	const login = resolve('/(auth)/login');
	// The public demo has no sign-up, so the main buttons lead to the shared demo login.
	const startHref = $derived(page.data.demo ? login : resolve('/(auth)/signup'));
	const createLabel = $derived(page.data.demo ? m.landing_try_demo() : m.landing_create());

	/** A sample morning for the picture at the top, from 9:00 to 13:00. */
	const START = 9 * 60;
	const END = 13 * 60;
	const NOW = 11 * 60 + 20;
	const hours = [9, 10, 11, 12, 13];
	const sample = [
		{
			name: 'Alex Kim',
			color: 1,
			bookings: [
				{ start: 9 * 60 + 30, end: 11 * 60, client: 'Jane Stone', service: 'Balayage' },
				{ start: 11 * 60 + 15, end: 11 * 60 + 45, client: 'Kira Okafor', service: 'Dry cut' },
				{ start: 12 * 60, end: 12 * 60 + 45, client: 'Omar Rahman', service: 'Cut and blow dry' }
			]
		},
		{
			name: 'Sam Rivera',
			color: 0,
			bookings: [
				{ start: 9 * 60, end: 9 * 60 + 45, client: 'Priya Carter', service: 'Blow dry' },
				{ start: 10 * 60, end: 11 * 60, client: 'Noah Laurent', service: 'Root touch-up' },
				{
					start: 11 * 60 + 30,
					end: 12 * 60 + 30,
					client: 'Nia Reyes',
					service: 'Deep conditioning'
				}
			]
		},
		{
			name: 'Jo Park',
			color: 2,
			bookings: [
				{ start: 9 * 60 + 15, end: 10 * 60 + 15, client: 'Grace Wong', service: 'Colour' },
				{ start: 10 * 60 + 45, end: 11 * 60 + 30, client: 'Maya Walsh', service: 'Dry cut' },
				{ start: 12 * 60 + 15, end: 13 * 60, client: 'Ben Carter', service: 'Beard trim' }
			]
		}
	];

	const PX_PER_MINUTE = 1.1;
	const px = (minutes: number) => `${minutes * PX_PER_MINUTE}px`;
	const clock = (minutes: number) =>
		new Intl.DateTimeFormat('en-US', {
			hour: 'numeric',
			minute: '2-digit',
			timeZone: 'UTC'
		}).format(Date.UTC(2026, 0, 1, Math.floor(minutes / 60), minutes % 60));

	const features = [
		{ title: () => m.landing_feature_book(), text: () => m.landing_feature_book_text() },
		{ title: () => m.landing_feature_clients(), text: () => m.landing_feature_clients_text() },
		{ title: () => m.landing_feature_reminders(), text: () => m.landing_feature_reminders_text() },
		{ title: () => m.landing_feature_reports(), text: () => m.landing_feature_reports_text() }
	];
</script>

<svelte:head>
	<title>{m.landing_title()}</title>
	<meta name="description" content={m.landing_description()} />
</svelte:head>

<a
	href="#main-content"
	class="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-medium text-fg shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
>
	{m.skip_to_content()}
</a>

<header class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
	<Logo />
	<div class="flex items-center gap-2 sm:gap-3">
		<div class="w-28 shrink-0"><ThemeToggle /></div>
		<nav aria-label={m.landing_nav()} class="flex items-center gap-2">
			<a class="btn btn-ghost" href={login}>{m.landing_sign_in()}</a>
			<a class="btn btn-primary hidden sm:inline-flex" href={startHref}>{createLabel}</a>
		</nav>
	</div>
</header>

<main id="main-content" tabindex="-1" class="focus:outline-none">
	<section
		aria-labelledby="landing-heading"
		class="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-8 pb-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-16"
	>
		<div>
			<h1
				id="landing-heading"
				class="text-[2.5rem] leading-[1.05] font-bold tracking-[-0.03em] text-balance text-fg sm:text-[3.25rem]"
			>
				{m.landing_headline()}
			</h1>
			<p class="mt-5 max-w-[34rem] text-lg leading-relaxed text-fg-muted">{m.landing_lead()}</p>
			<div class="mt-8 flex flex-wrap items-center gap-3">
				<a class="btn btn-primary h-12 px-6 text-base" href={startHref}>{createLabel}</a>
				<a class="btn btn-secondary h-12 px-6 text-base" href={login}>{m.landing_sign_in()}</a>
			</div>
			<p class="mt-4 text-sm text-fg-muted">{m.landing_free()}</p>
		</div>

		<!-- A sample morning from the calendar, drawn with the app's own styles. -->
		<figure
			role="img"
			aria-label={m.landing_sample_label()}
			class="overflow-hidden rounded-xl border border-border bg-surface"
		>
			<div class="relative flex min-w-0" aria-hidden="true">
				<div class="w-14 shrink-0 border-r border-border">
					<div class="h-11 border-b border-border"></div>
					<div class="relative" style:height={px(END - START)}>
						<!-- The last hour is the bottom edge, so it has no label. -->
						{#each hours.slice(0, -1) as hour (hour)}
							<span
								class="absolute right-2 -translate-y-1/2 text-[10px] font-semibold text-fg"
								style:top={px((hour - 9) * 60)}
							>
								{clock(hour * 60)}
							</span>
						{/each}
					</div>
				</div>
				{#each sample as column (column.name)}
					<div
						class={[
							'min-w-0 flex-1 border-r border-border last:border-r-0',
							stylistClass(column.color)
						]}
					>
						<p
							class="flex h-11 items-center truncate border-b-[3px] border-(--stylist) px-2.5 text-xs font-bold text-fg"
						>
							{column.name}
						</p>
						<div class="relative" style:height={px(END - START)}>
							{#each hours.slice(1) as hour (hour)}
								<span
									class="absolute inset-x-0 border-t border-border-input/40"
									style:top={px((hour - 9) * 60)}
								></span>
							{/each}
							{#each column.bookings as booking (booking.client)}
								<div
									class="stylist-card absolute inset-x-1 z-10 overflow-hidden rounded-sm border px-1.5 py-1 text-[11px] leading-snug"
									style:top={`calc(${px(booking.start - START)} + 1px)`}
									style:height={`calc(${px(booking.end - booking.start)} - 2px)`}
								>
									<p class="truncate font-semibold text-fg">{booking.client}</p>
									<p class="truncate text-fg-muted">{booking.service}</p>
								</div>
							{/each}
						</div>
					</div>
				{/each}

				<!-- The "now" line, as in the calendar: behind the cards, so it never covers a name. -->
				<div
					class="absolute inset-x-0 z-[5] flex items-center"
					style:top={`calc(2.75rem + ${px(NOW - START)})`}
				>
					<span
						class="ml-0.5 w-[3.25rem] shrink-0 rounded-full bg-accent py-0.5 text-center text-[9px] font-bold text-accent-fg"
					>
						{clock(NOW)}
					</span>
					<span class="h-[2px] flex-1 bg-accent"></span>
				</div>
			</div>
		</figure>
	</section>

	<section aria-labelledby="features-heading" class="border-t border-border bg-surface">
		<div class="mx-auto max-w-6xl px-5 py-16 sm:px-8">
			<h2 id="features-heading" class="max-w-xl text-2xl font-bold tracking-[-0.02em] text-fg">
				{m.landing_features_heading()}
			</h2>
			<ul class="mt-10 grid gap-x-12 gap-y-10 sm:grid-cols-2">
				{#each features as feature (feature.title())}
					<li class="border-t border-border pt-5">
						<h3 class="font-bold text-fg">{feature.title()}</h3>
						<p class="mt-2 max-w-md leading-relaxed text-fg-muted">{feature.text()}</p>
					</li>
				{/each}
			</ul>
		</div>
	</section>

	<section aria-labelledby="start-heading" class="mx-auto max-w-6xl px-5 py-16 sm:px-8">
		<h2 id="start-heading" class="text-2xl font-bold tracking-[-0.02em] text-fg">
			{m.landing_start_heading()}
		</h2>
		<p class="mt-2 max-w-xl text-fg-muted">{m.landing_start_text()}</p>
		<a class="btn btn-primary mt-6 h-12 px-6 text-base" href={startHref}>{createLabel}</a>
	</section>
</main>

<footer class="border-t border-border">
	<div
		class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-fg-muted sm:px-8"
	>
		<Logo size="sm" />
		<p>{m.auth_footer()}</p>
	</div>
</footer>
