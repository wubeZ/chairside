<script lang="ts">
	import { Info } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	type Props = { children: Snippet; class?: string };

	let { children, class: className = '' }: Props = $props();
</script>

<!-- Explains what's different in the public demo. Accent text on accent-soft is 7.7:1 or more. -->
<div
	class={[
		'flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2.5 text-sm text-accent-text',
		className
	]}
>
	<Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
	<div class="min-w-0">{@render children()}</div>
</div>
