<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { ask } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const location = $derived(data.location);
</script>

<svelte:head>
	<title>{m.locations_edit_title({ name: location.name })} - {m.app_name()}</title>
</svelte:head>

<Toast message={form?.saved ? m.common_saved() : undefined} source={form} />

<PageHeader
	title={m.locations_edit_title({ name: location.name })}
	back={{ href: resolve('/(app)/settings/locations'), label: m.locations_title() }}
/>

<div class="mb-4 max-w-3xl">
	<FormMessage kind="error" message={form?.statusError} />
</div>

<div class="card card-body max-w-3xl">
	<LocationForm
		action="?/save"
		submitLabel={m.common_save()}
		locale={data.company.locale}
		initial={location}
		hours={location.openingHours}
		values={form?.values}
		errors={form?.errors}
	/>
</div>

<form
	method="POST"
	action="?/setActive"
	class="mt-6"
	use:enhance={async ({ cancel }) => {
		if (!location.isActive) return;
		const confirmed = await ask({
			title: m.locations_deactivate_confirm({ name: location.name }),
			message: m.locations_deactivate_confirm_detail(),
			confirmLabel: m.locations_deactivate()
		});
		if (!confirmed) cancel();
	}}
>
	<input type="hidden" name="isActive" value={location.isActive ? 'false' : 'true'} />
	<button type="submit" class={location.isActive ? 'btn btn-danger' : 'btn btn-secondary'}>
		{location.isActive ? m.locations_deactivate() : m.locations_reactivate()}
	</button>
</form>
