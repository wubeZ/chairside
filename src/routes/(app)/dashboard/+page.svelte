<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const activeLocation = $derived(
		data.locations.find((location) => location.id === data.activeLocationId)
	);
</script>

<svelte:head>
	<title>{m.dashboard_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title">{m.dashboard_title()}</h1>
<p class="mt-2">{m.dashboard_welcome({ name: data.user.name })}</p>
<p class="mt-1 text-neutral-700">
	{activeLocation
		? m.dashboard_viewing_one({ location: activeLocation.name })
		: m.dashboard_viewing_all()}
</p>
<p class="mt-4 text-sm text-neutral-600">{m.dashboard_coming()}</p>
