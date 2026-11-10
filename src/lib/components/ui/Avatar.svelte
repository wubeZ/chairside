<script lang="ts">
	import { initials } from '#lib/initials.ts';

	type Props = { name: string; size?: 'sm' | 'md' | 'lg' };

	let { name, size = 'sm' }: Props = $props();
</script>

<!-- Decorative: the name always appears next to it. -->
<span
	class={[
		'inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-muted font-semibold text-fg-muted',
		{ sm: 'size-7 text-[11px]', md: 'size-9 text-sm', lg: 'size-12 text-base' }[size]
	]}
	aria-hidden="true"
>
	{initials(name)}
</span>
