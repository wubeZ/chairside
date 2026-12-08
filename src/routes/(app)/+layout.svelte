<script lang="ts">
	import { tick } from 'svelte';
	import {
		Building2,
		CalendarDays,
		ChartColumn,
		Globe,
		Contact,
		History,
		LayoutDashboard,
		LogOut,
		MapPin,
		Menu,
		MessageCircle,
		Scissors,
		Search,
		Users,
		UsersRound,
		X
	} from '@lucide/svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { authClient } from '#lib/auth-client.ts';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
	import Logo from '#lib/components/ui/Logo.svelte';
	import { initials } from '#lib/initials.ts';
	import ThemeToggle from '#lib/components/ui/ThemeToggle.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let searchOpen = $state(false);
	// The hint matches the keyboard: ⌘K on Apple devices, Ctrl K elsewhere. Set after load.
	let shortcut = $state('Ctrl K');
	$effect(() => {
		if (/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = '⌘K';
	});

	const isStylist = $derived(data.role === 'stylist');
	const isManager = $derived(data.role === 'manager');

	// A stylist only has their own calendar. The server refuses every other page too.
	const stylistGroups = $derived([
		{
			id: 'workspace',
			label: m.nav_group_workspace(),
			items: [{ href: resolve('/(app)/calendar'), label: m.nav_calendar(), icon: CalendarDays }]
		}
	]);

	const fullGroups = $derived([
		{
			id: 'workspace',
			label: m.nav_group_workspace(),
			items: [
				{ href: resolve('/(app)/dashboard'), label: m.nav_dashboard(), icon: LayoutDashboard },
				{ href: resolve('/(app)/calendar'), label: m.nav_calendar(), icon: CalendarDays },
				{ href: resolve('/(app)/clients'), label: m.nav_clients(), icon: Users },
				{ href: resolve('/(app)/reminders'), label: m.nav_reminders(), icon: MessageCircle }
			]
		},
		{
			id: 'business',
			label: m.nav_group_business(),
			items: [
				// Services are company-wide, so managers leave them to owners and admins.
				...(isManager
					? []
					: [{ href: resolve('/(app)/services'), label: m.nav_services(), icon: Scissors }]),
				{ href: resolve('/(app)/staff'), label: m.nav_staff(), icon: Contact },
				{ href: resolve('/(app)/reports'), label: m.nav_reports(), icon: ChartColumn }
			]
		},
		{
			id: 'settings',
			label: m.nav_group_settings(),
			items: [
				{ href: resolve('/(app)/settings/locations'), label: m.nav_locations(), icon: MapPin },
				{ href: resolve('/(app)/settings/company'), label: m.nav_company(), icon: Building2 },
				{ href: resolve('/(app)/settings/team'), label: m.nav_team(), icon: UsersRound },
				...(data.role === 'owner'
					? [
							{
								href: resolve('/(app)/settings/online-booking'),
								label: m.nav_online_booking(),
								icon: Globe
							},
							{ href: resolve('/(app)/settings/activity'), label: m.nav_activity(), icon: History }
						]
					: [])
			]
		}
	]);

	// Managers run their locations: no company settings.
	const groups = $derived(
		isStylist
			? stylistGroups
			: isManager
				? fullGroups.filter((group) => group.id !== 'settings')
				: fullGroups
	);

	const returnTo = $derived(page.url.pathname + page.url.search);
	const userInitials = $derived(initials(data.user.name));

	// On small screens the sidebar opens over the page as a menu.
	let menuOpen = $state(false);
	let menuButton = $state<HTMLButtonElement>();
	let sidebar = $state<HTMLElement>();

	async function openMenu() {
		menuOpen = true;
		await tick();
		sidebar?.querySelector<HTMLElement>('a, button, select')?.focus();
	}

	function closeMenu() {
		if (!menuOpen) return;
		menuOpen = false;
		menuButton?.focus();
	}

	afterNavigate(() => {
		menuOpen = false;
	});

	async function signOut() {
		await authClient.signOut();
		await goto(resolve('/(auth)/login'), { invalidateAll: true });
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape') closeMenu();
	}}
/>

<a
	href="#main-content"
	class="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-medium text-fg shadow-lg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
>
	{m.skip_to_content()}
</a>

{#if navigating.to}
	<div class="loading-bar" aria-hidden="true"></div>
{/if}

{#if !isStylist}
	<CommandPalette pages={groups.flatMap((group) => group.items)} bind:open={searchOpen} />
{/if}

<div class="min-h-screen xl:flex">
	<!-- Top bar, only on small screens. -->
	<div
		class="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface/95 px-4 py-2.5 backdrop-blur xl:hidden print:hidden"
	>
		<Logo size="sm" />
		<button
			bind:this={menuButton}
			type="button"
			class="btn btn-ghost px-2.5"
			aria-expanded={menuOpen}
			aria-controls="sidebar"
			onclick={openMenu}
		>
			<Menu class="size-5" aria-hidden="true" />
			<span class="sr-only">{m.nav_open_menu()}</span>
		</button>
	</div>

	{#if menuOpen}
		<button
			type="button"
			class="fixed inset-0 z-40 bg-black/40 xl:hidden"
			tabindex="-1"
			aria-label={m.nav_close_menu()}
			onclick={closeMenu}
		></button>
	{/if}

	<aside
		bind:this={sidebar}
		id="sidebar"
		class={[
			'fixed inset-y-0 left-0 z-50 w-72 flex-col overflow-y-auto border-r border-border bg-canvas xl:sticky xl:top-0 xl:z-auto xl:flex xl:h-screen xl:w-64 xl:shrink-0 print:hidden!',
			menuOpen ? 'flex shadow-xl' : 'hidden'
		]}
		aria-label={m.nav_sidebar()}
	>
		<div class="flex items-center justify-between px-5 pt-5 pb-4">
			<Logo />
			<button type="button" class="btn btn-ghost px-2 xl:hidden" onclick={closeMenu}>
				<X class="size-5" aria-hidden="true" />
				<span class="sr-only">{m.nav_close_menu()}</span>
			</button>
		</div>

		<div class="mx-3 mb-4 rounded-lg border border-border bg-surface p-3">
			<p class="truncate text-sm font-semibold text-fg">{data.company.name}</p>
			{#if data.locations.length > 1}
				<form method="POST" action={resolve('/(app)/switch-location')} class="mt-2">
					<input type="hidden" name="returnTo" value={returnTo} />
					<label for="location-switcher" class="text-xs font-medium text-fg-muted">
						{m.switcher_label()}
					</label>
					<select
						id="location-switcher"
						aria-describedby="location-switcher-hint"
						name="locationId"
						value={data.activeLocationId}
						onchange={(event) => event.currentTarget.form?.requestSubmit()}
						class="input mt-1 min-h-9 py-1.5"
					>
						{#if !isStylist && !isManager}
							<option value="all">{m.switcher_all()}</option>
						{/if}
						{#each data.locations as location (location.id)}
							<option value={location.id}>{location.name}</option>
						{/each}
					</select>
					<p id="location-switcher-hint" class="mt-1 text-xs text-fg-muted">
						{m.switcher_hint()}
					</p>
					<noscript>
						<button type="submit" class="btn btn-secondary btn-sm mt-2 w-full">
							{m.switcher_apply()}
						</button>
					</noscript>
				</form>
			{:else if data.locations[0]}
				<p class="mt-0.5 flex items-center gap-1 truncate text-xs text-fg-muted">
					<MapPin class="size-3.5 shrink-0" aria-hidden="true" />
					{data.locations[0].name}
				</p>
			{/if}
		</div>

		{#if !isStylist}
			<div class="mx-3 mb-4">
				<button
					type="button"
					class="flex w-full items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-muted transition-colors hover:border-border-input/60 hover:text-fg"
					aria-haspopup="dialog"
					onclick={() => {
						closeMenu();
						searchOpen = true;
					}}
				>
					<Search class="size-4 shrink-0" aria-hidden="true" />
					<span class="flex-1 text-left">{m.search_open()}</span>
					<kbd class="rounded border border-border px-1.5 text-[11px]" aria-hidden="true">
						{shortcut}
					</kbd>
				</button>
			</div>
		{/if}

		<nav aria-label={m.nav_main()} class="flex-1 space-y-5 px-3">
			{#each groups as group (group.id)}
				<div>
					<p id="nav-{group.id}" class="mb-1 px-3 text-xs font-medium text-fg-subtle">
						{group.label}
					</p>
					<ul aria-labelledby="nav-{group.id}" class="space-y-0.5">
						{#each group.items as item (item.href)}
							{@const current = page.url.pathname.startsWith(item.href)}
							{@const Icon = item.icon}
							<li>
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
								<a
									href={item.href}
									aria-current={current ? 'page' : undefined}
									class={[
										'flex min-h-9 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
										current
											? 'bg-accent-soft text-accent-text'
											: 'text-fg-muted hover:bg-muted hover:text-fg'
									]}
								>
									<Icon class="size-4.5 shrink-0" aria-hidden="true" />
									{item.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</nav>

		<div class="mt-6 space-y-3 border-t border-border p-3">
			<ThemeToggle />
			<div class="flex items-center gap-1">
				<a
					href={resolve('/(app)/account')}
					aria-current={page.url.pathname.startsWith(resolve('/(app)/account'))
						? 'page'
						: undefined}
					class="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted aria-[current=page]:bg-accent-soft"
				>
					<span
						class="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold text-fg"
						aria-hidden="true"
					>
						{userInitials}
					</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate text-sm font-medium text-fg">{data.user.name}</span>
						<span class="block truncate text-xs text-fg-muted">{m.nav_account()}</span>
					</span>
				</a>
				<button
					type="button"
					class="btn btn-ghost size-10 shrink-0 px-0"
					title={m.nav_sign_out()}
					onclick={signOut}
				>
					<LogOut class="size-4" aria-hidden="true" />
					<span class="sr-only">{m.nav_sign_out()}</span>
				</button>
			</div>
		</div>
	</aside>

	<main
		id="main-content"
		tabindex="-1"
		inert={menuOpen}
		class="min-w-0 flex-1 px-4 py-6 focus:outline-none sm:px-8 sm:py-8 print:p-0"
	>
		<div class="mx-auto max-w-6xl">
			{#if data.demo}
				<DemoNotice class="mb-6 print:hidden">{m.demo_banner()}</DemoNotice>
			{/if}
			{@render children()}
		</div>
	</main>
</div>
