<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const location = $derived(data.location);
</script>

<svelte:head>
	<title>{m.locations_edit_title({ name: location.name })} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/settings/locations')}>{m.locations_title()}</a>
</p>
<h1 class="page-title mb-4">{m.locations_edit_title({ name: location.name })}</h1>

<div class="mb-4 max-w-2xl">
	<FormMessage kind="success" message={form?.saved ? m.common_saved() : undefined} />
	<FormMessage kind="error" message={form?.statusError} />
</div>

<LocationForm
	action="?/save"
	submitLabel={m.common_save()}
	locale={data.company.locale}
	initial={location}
	hours={location.openingHours}
	values={form?.values}
	errors={form?.errors}
/>

<form
	method="POST"
	action="?/setActive"
	class="mt-8 max-w-2xl border-t border-neutral-200 pt-4"
	use:enhance={({ cancel }) => {
		if (location.isActive && !confirm(m.locations_deactivate_confirm({ name: location.name }))) {
			cancel();
		}
	}}
>
	<input type="hidden" name="isActive" value={location.isActive ? 'false' : 'true'} />
	<button type="submit" class={location.isActive ? 'btn btn-danger' : 'btn btn-secondary'}>
		{location.isActive ? m.locations_deactivate() : m.locations_reactivate()}
	</button>
</form>
