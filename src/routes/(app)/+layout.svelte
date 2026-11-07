<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const nav = $derived([
		{ href: resolve('/(app)/dashboard'), label: m.nav_dashboard() },
		{ href: resolve('/(app)/calendar'), label: m.nav_calendar() },
		{ href: resolve('/(app)/clients'), label: m.nav_clients() },
		{ href: resolve('/(app)/services'), label: m.nav_services() },
		{ href: resolve('/(app)/staff'), label: m.nav_staff() },
		{ href: resolve('/(app)/reports'), label: m.nav_reports() },
		{ href: resolve('/(app)/settings/locations'), label: m.nav_locations() },
		{ href: resolve('/(app)/settings/company'), label: m.nav_company() },
		{ href: resolve('/(app)/settings/team'), label: m.nav_team() },
		...(data.role === 'owner'
			? [{ href: resolve('/(app)/settings/activity'), label: m.nav_activity() }]
			: [])
	]);

	const returnTo = $derived(page.url.pathname + page.url.search);

	async function signOut() {
		await authClient.signOut();
		await goto(resolve('/(auth)/login'), { invalidateAll: true });
	}
</script>

<a
	href="#main-content"
	class="sr-only z-50 rounded-md bg-white px-4 py-2 font-medium focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
>
	{m.skip_to_content()}
</a>

<div class="flex min-h-screen flex-col md:flex-row">
	<aside
		class="flex shrink-0 flex-col gap-6 border-b border-neutral-200 bg-neutral-50 p-4 md:w-60 md:border-r md:border-b-0"
	>
		<div>
			<p class="text-sm font-semibold text-accent-700">{m.app_name()}</p>
			<p class="mt-1 truncate font-medium">{data.company.name}</p>
		</div>

		{#if data.locations.length > 1}
			<form method="POST" action={resolve('/(app)/switch-location')}>
				<input type="hidden" name="returnTo" value={returnTo} />
				<label for="location-switcher" class="block text-sm font-medium text-neutral-800">
					{m.switcher_label()}
				</label>
				<select
					id="location-switcher"
					aria-describedby="location-switcher-hint"
					name="locationId"
					value={data.activeLocationId}
					onchange={(event) => event.currentTarget.form?.requestSubmit()}
					class="mt-1 block min-h-10 w-full rounded-md border-neutral-400 focus:border-accent-700 focus:ring-accent-700"
				>
					<option value="all">{m.switcher_all()}</option>
					{#each data.locations as location (location.id)}
						<option value={location.id}>{location.name}</option>
					{/each}
				</select>
				<p id="location-switcher-hint" class="mt-1 text-xs text-neutral-700">
					{m.switcher_hint()}
				</p>
				<noscript>
					<button type="submit" class="btn btn-secondary mt-2 w-full">{m.switcher_apply()}</button>
				</noscript>
			</form>
		{/if}

		<nav aria-label={m.nav_main()}>
			<ul class="flex flex-wrap gap-1 md:flex-col">
				{#each nav as item (item.href)}
					{@const current = page.url.pathname.startsWith(item.href)}
					<li>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved in nav -->
						<a
							href={item.href}
							aria-current={current ? 'page' : undefined}
							class={[
								'block min-h-10 rounded-md px-3 py-2 text-sm font-medium',
								current ? 'bg-accent-100 text-accent-800' : 'text-neutral-800 hover:bg-neutral-200'
							]}
						>
							{item.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="md:mt-auto">
			<p class="truncate text-sm text-neutral-700">{data.user.email}</p>
			<button type="button" class="btn btn-secondary mt-2 w-full" onclick={signOut}>
				{m.nav_sign_out()}
			</button>
		</div>
	</aside>

	<main id="main-content" tabindex="-1" class="min-w-0 flex-1 p-6 focus:outline-none">
		{@render children()}
	</main>
</div>
