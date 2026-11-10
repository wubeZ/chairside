<script lang="ts">
	import type { Component } from 'svelte';
	import { Search, UserRound } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';

	type Page = {
		href: string;
		label: string;
		icon: Component<{ class?: string; 'aria-hidden'?: 'true' }>;
	};
	type Result = { id: string; href: string; label: string; detail?: string; icon: Page['icon'] };
	type ClientMatch = { id: string; name: string; detail: string };

	let { pages, open = $bindable(false) }: { pages: Page[]; open?: boolean } = $props();

	let dialog = $state<HTMLDialogElement>();
	let query = $state('');
	let clients = $state<ClientMatch[]>([]);
	let active = $state(0);

	const pageResults = $derived(
		pages
			.filter((page) => page.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
			.map((page) => ({ id: page.href, href: page.href, label: page.label, icon: page.icon }))
	);
	const clientResults = $derived(
		clients.map((client) => ({
			id: client.id,
			href: resolve('/(app)/clients/[id]', { id: client.id }),
			label: client.name,
			detail: client.detail,
			icon: UserRound
		}))
	);
	const results: Result[] = $derived([...clientResults, ...pageResults]);

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});

	// Clients come from the server, a moment after typing stops; older replies are ignored.
	let latest = 0;
	$effect(() => {
		const text = query.trim();
		active = 0;
		if (text.length < 2) {
			clients = [];
			return;
		}
		const request = ++latest;
		const timer = setTimeout(async () => {
			const response = await fetch(
				`${resolve('/(app)/calendar/client-search')}?q=${encodeURIComponent(text)}`
			);
			if (request === latest && response.ok) clients = (await response.json()).slice(0, 6);
		}, 150);
		return () => clearTimeout(timer);
	});

	function close() {
		open = false;
		query = '';
		clients = [];
	}

	async function choose(result: Result | undefined) {
		if (!result) return;
		close();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- every href is resolved above
		await goto(result.href);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + results.length) % Math.max(results.length, 1);
			document.getElementById(`search-option-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter') {
			event.preventDefault();
			void choose(results[active]);
		}
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			open = !open;
		}
	}}
/>

<dialog
	bind:this={dialog}
	aria-label={m.search_title()}
	class="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-xl border border-border bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
	onclose={close}
	onclick={(event) => {
		// A click on the backdrop lands on the dialog itself.
		if (event.target === dialog) close();
	}}
>
	<!-- Only rendered while open, so the closed dialog leaves nothing in the page. -->
	{#if open}
		<div class="flex items-center gap-3 border-b border-border px-4">
			<Search class="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
			<input
				bind:value={query}
				{onkeydown}
				type="text"
				role="combobox"
				aria-label={m.search_label()}
				aria-expanded={results.length > 0}
				aria-controls="search-results"
				aria-activedescendant={results.length > 0 ? `search-option-${active}` : undefined}
				aria-autocomplete="list"
				autocomplete="off"
				spellcheck="false"
				placeholder={m.search_placeholder()}
				class="h-12 w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
			/>
			<kbd
				class="hidden rounded border border-border px-1.5 py-0.5 text-[11px] text-fg-muted sm:block"
			>
				Esc
			</kbd>
		</div>

		<ul
			id="search-results"
			role="listbox"
			aria-label={m.search_results()}
			class="max-h-80 overflow-y-auto p-2"
		>
			{#each results as result, index (result.id)}
				{@const Icon = result.icon}
				<!-- Keys are handled on the search box, as the combobox pattern expects; this is for pointers. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="search-option-{index}"
					role="option"
					aria-selected={index === active}
					class={[
						'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm',
						index === active ? 'bg-accent-soft text-accent-text' : 'text-fg'
					]}
					onpointermove={() => (active = index)}
					onclick={() => choose(result)}
				>
					<Icon class="size-4 shrink-0 opacity-70" aria-hidden="true" />
					<span class="min-w-0 flex-1 truncate">{result.label}</span>
					{#if result.detail}
						<span class="truncate text-xs text-fg-muted">{result.detail}</span>
					{/if}
				</li>
			{:else}
				<li class="px-3 py-6 text-center text-sm text-fg-muted">{m.search_nothing()}</li>
			{/each}
		</ul>
	{/if}
</dialog>
