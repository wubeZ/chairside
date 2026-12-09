<script lang="ts">
	import { onMount } from 'svelte';
	import { Keyboard } from '@lucide/svelte';
	import { isTypingTarget, shortcutFor, type ShortcutAction } from '#lib/calendar-shortcuts.ts';
	import { m } from '#lib/paraglide/messages.js';

	let {
		canEdit,
		onaction
	}: {
		/** Stylists can't book, so the "new appointment" shortcut is left out for them. */
		canEdit: boolean;
		onaction: (action: Exclude<ShortcutAction, 'help'>) => void;
	} = $props();

	/** Single-key shortcuts can be turned off (WCAG 2.1.4), and the choice is kept in this browser. */
	const STORAGE_KEY = 'chairside:calendar-shortcuts';
	let enabled = $state(true);
	let dialog = $state<HTMLDialogElement>();

	onMount(() => {
		enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
	});

	function setEnabled(value: boolean) {
		enabled = value;
		if (value) localStorage.removeItem(STORAGE_KEY);
		else localStorage.setItem(STORAGE_KEY, 'off');
	}

	function onkeydown(event: KeyboardEvent) {
		if (!enabled || event.defaultPrevented || document.querySelector('dialog[open]')) return;
		const action = shortcutFor(event, isTypingTarget(event.target));
		if (!action || (action === 'new' && !canEdit)) return;
		event.preventDefault();
		if (action === 'help') dialog?.showModal();
		else onaction(action);
	}

	const rows = $derived(
		[
			{ key: 'N', label: m.calendar_shortcut_new(), show: canEdit },
			{ key: 'T', label: m.calendar_shortcut_today(), show: true },
			{
				key: '←',
				spoken: m.calendar_key_left(),
				label: m.calendar_shortcut_previous(),
				show: true
			},
			{ key: '→', spoken: m.calendar_key_right(), label: m.calendar_shortcut_next(), show: true },
			{ key: 'D', label: m.calendar_shortcut_day(), show: true },
			{ key: 'W', label: m.calendar_shortcut_week(), show: true },
			{ key: '?', label: m.calendar_shortcut_help(), show: true }
		].filter((row) => row.show)
	);
</script>

<svelte:window {onkeydown} />

<button type="button" class="btn btn-ghost btn-sm min-h-8" onclick={() => dialog?.showModal()}>
	<Keyboard class="size-4" aria-hidden="true" />
	{m.calendar_shortcuts()}
</button>

<dialog
	bind:this={dialog}
	aria-labelledby="shortcuts-title"
	class="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-border bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
>
	<form method="dialog" class="p-6">
		<h2 id="shortcuts-title" class="text-base font-semibold">{m.calendar_shortcuts()}</h2>
		<dl class="mt-4 space-y-2 text-sm">
			{#each rows as row (row.label)}
				<div class="flex items-center justify-between gap-4">
					<dt class="text-fg-muted">{row.label}</dt>
					<dd>
						<kbd
							class="inline-flex min-w-7 justify-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-fg"
						>
							{#if row.spoken}
								<span aria-hidden="true">{row.key}</span>
								<span class="sr-only">{row.spoken}</span>
							{:else}
								{row.key}
							{/if}
						</kbd>
					</dd>
				</div>
			{/each}
		</dl>
		<p class="mt-4 text-xs text-fg-muted">{m.calendar_shortcuts_note()}</p>
		<label class="mt-4 flex items-center gap-2 text-sm">
			<input
				type="checkbox"
				class="size-4"
				checked={enabled}
				onchange={(event) => setEnabled(event.currentTarget.checked)}
			/>
			{m.calendar_shortcuts_enabled()}
		</label>
		<div class="mt-6 flex justify-end">
			<button type="submit" class="btn btn-secondary">{m.common_close()}</button>
		</div>
	</form>
</dialog>
