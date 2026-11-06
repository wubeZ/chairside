<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import { minorToInput } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const service = $derived(data.service);
</script>

<svelte:head>
	<title>{m.services_edit_title({ name: service.name })} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/services')}>{m.services_title()}</a>
</p>
<h1 class="page-title mb-4">{m.services_edit_title({ name: service.name })}</h1>

<div class="mb-4 max-w-lg">
	<FormMessage kind="success" message={form?.saved ? m.common_saved() : undefined} />
</div>

<ServiceForm
	action="?/save"
	submitLabel={m.common_save()}
	currency={data.company.currency}
	categories={data.categories}
	initial={{
		name: service.name,
		category: service.category,
		price: minorToInput(service.priceMinor, data.company.currency),
		durationMinutes: String(service.durationMinutes)
	}}
	values={form?.values}
	errors={form?.errors}
/>

<form
	method="POST"
	action="?/setActive"
	class="mt-8 max-w-lg border-t border-neutral-200 pt-4"
	use:enhance={({ cancel }) => {
		if (service.isActive && !confirm(m.services_deactivate_confirm({ name: service.name }))) {
			cancel();
		}
	}}
>
	<input type="hidden" name="isActive" value={service.isActive ? 'false' : 'true'} />
	<button type="submit" class={service.isActive ? 'btn btn-danger' : 'btn btn-secondary'}>
		{service.isActive ? m.services_deactivate() : m.services_reactivate()}
	</button>
</form>
