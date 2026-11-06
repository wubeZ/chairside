<script lang="ts">
	import { onMount } from 'svelte';

	type Props = { label: string; pending: boolean };

	let { label, pending }: Props = $props();

	// Auth forms submit through the browser client, so stay disabled until the page hydrates.
	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});
</script>

<button type="submit" class="btn btn-primary w-full" disabled={!hydrated || pending}>
	{label}
</button>
