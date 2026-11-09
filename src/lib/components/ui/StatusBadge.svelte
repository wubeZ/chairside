<script lang="ts">
	import Badge, { type Tone } from '#lib/components/ui/Badge.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Status = 'booked' | 'completed' | 'cancelled' | 'no_show';

	let { status }: { status: Status } = $props();

	const styles: Record<Status, { tone: Tone; label: () => string }> = {
		booked: { tone: 'info', label: () => m.status_booked() },
		completed: { tone: 'success', label: () => m.status_completed() },
		cancelled: { tone: 'neutral', label: () => m.status_cancelled() },
		no_show: { tone: 'warning', label: () => m.status_no_show() }
	};
</script>

<Badge tone={styles[status].tone}>{styles[status].label()}</Badge>
