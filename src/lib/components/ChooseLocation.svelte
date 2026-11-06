<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { locations: { id: string; name: string }[] };

	let { locations }: Props = $props();

	const returnTo = $derived(page.url.pathname + page.url.search);
</script>

<h1 class="page-title mb-2">{m.calendar_choose_location()}</h1>
<p class="mb-4 text-neutral-700">{m.calendar_choose_location_intro()}</p>

<ul class="flex max-w-md flex-col gap-2">
	{#each locations as location (location.id)}
		<li>
			<form method="POST" action={resolve('/(app)/switch-location')}>
				<input type="hidden" name="locationId" value={location.id} />
				<input type="hidden" name="returnTo" value={returnTo} />
				<button type="submit" class="btn btn-secondary w-full">{location.name}</button>
			</form>
		</li>
	{/each}
</ul>
