<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { MapPin } from '@lucide/svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { locations: { id: string; name: string }[] };

	let { locations }: Props = $props();

	const returnTo = $derived(page.url.pathname + page.url.search);
</script>

<PageHeader title={m.calendar_choose_location()} description={m.calendar_choose_location_intro()} />

<ul class="grid max-w-2xl gap-3 sm:grid-cols-2">
	{#each locations as location (location.id)}
		<li>
			<form method="POST" action={resolve('/(app)/switch-location')}>
				<input type="hidden" name="locationId" value={location.id} />
				<input type="hidden" name="returnTo" value={returnTo} />
				<button
					type="submit"
					class="card flex w-full cursor-pointer items-center gap-3 p-4 text-left font-medium hover:bg-muted"
				>
					<MapPin class="size-5 text-fg-subtle" aria-hidden="true" />
					{location.name}
				</button>
			</form>
		</li>
	{/each}
</ul>
