<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	type Props = { size?: 'sm' | 'md' | 'lg'; showName?: boolean };

	let { size = 'md', showName = true }: Props = $props();

	const box = $derived({ sm: 'size-7', md: 'size-8', lg: 'size-10' }[size]);
	const text = $derived({ sm: 'text-sm', md: 'text-base', lg: 'text-xl' }[size]);
</script>

<span class="inline-flex items-center gap-2.5">
	<!-- The mark is a stylised salon chair seen from the side, in a rounded square. -->
	<svg class={[box, 'shrink-0 text-primary']} viewBox="0 0 32 32" aria-hidden="true" fill="none">
		<rect width="32" height="32" rx="8" fill="currentColor" />
		<path
			d="M11 8.5v9.5h10.5M11 18l-1.5 5.5M21.5 18l1.5 5.5M14.5 13.5h7"
			stroke="var(--primary-fg)"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
	{#if showName}
		<span class={[text, 'font-semibold tracking-tight text-fg']}>{m.app_name()}</span>
	{/if}
</span>
