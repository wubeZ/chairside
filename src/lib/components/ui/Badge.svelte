<script lang="ts">
	import type { Snippet } from 'svelte';

	export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

	type Props = { tone?: Tone; children: Snippet };

	let { tone = 'neutral', children }: Props = $props();

	const tones: Record<Tone, string> = {
		neutral: 'bg-muted text-fg-muted',
		success: 'bg-success-soft text-success',
		warning: 'bg-warning-soft text-warning',
		danger: 'bg-danger-soft text-danger',
		info: 'bg-info-soft text-info'
	};
</script>

<!-- The text carries the meaning, so the colour never does it alone. -->
<span
	class={[
		'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
		tones[tone]
	]}
>
	<span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span>
	{@render children()}
</span>
