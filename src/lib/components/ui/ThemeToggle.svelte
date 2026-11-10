<script lang="ts">
	import { onMount } from 'svelte';
	import { Monitor, Moon, Sun } from '@lucide/svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Theme = 'system' | 'light' | 'dark';

	let theme = $state<Theme>('system');

	onMount(() => {
		const saved = document.documentElement.dataset.theme;
		theme = saved === 'light' || saved === 'dark' ? saved : 'system';
	});

	/** The server reads this cookie to render the right theme on the next page load. */
	function choose(next: Theme) {
		theme = next;
		const root = document.documentElement;
		if (next === 'system') {
			delete root.dataset.theme;
			document.cookie = 'theme=; path=/; max-age=0; samesite=lax';
		} else {
			root.dataset.theme = next;
			document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
		}
	}

	const options = [
		{ value: 'system', label: () => m.theme_system(), icon: Monitor },
		{ value: 'light', label: () => m.theme_light(), icon: Sun },
		{ value: 'dark', label: () => m.theme_dark(), icon: Moon }
	] as const;
</script>

<fieldset>
	<legend class="sr-only">{m.theme_label()}</legend>
	<div class="flex rounded-lg border border-border bg-muted p-0.5">
		{#each options as option (option.value)}
			{@const Icon = option.icon}
			<label
				class={[
					'flex min-h-8 flex-1 cursor-pointer items-center justify-center rounded-md has-focus-visible:outline-2 has-focus-visible:outline-primary',
					theme === option.value ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted hover:text-fg'
				]}
				title={option.label()}
			>
				<input
					type="radio"
					name="theme"
					value={option.value}
					checked={theme === option.value}
					onchange={() => choose(option.value)}
					class="sr-only"
				/>
				<Icon class="size-4" aria-hidden="true" />
				<span class="sr-only">{option.label()}</span>
			</label>
		{/each}
	</div>
</fieldset>
