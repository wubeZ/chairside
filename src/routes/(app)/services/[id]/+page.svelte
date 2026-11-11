<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import { minorToInput } from '#lib/money.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { ask } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const service = $derived(data.service);
</script>

<svelte:head>
	<title>{m.services_edit_title({ name: service.name })} - {m.app_name()}</title>
</svelte:head>

<Toast message={form?.saved ? m.common_saved() : undefined} source={form} />

<PageHeader
	title={m.services_edit_title({ name: service.name })}
	back={{ href: resolve('/(app)/services'), label: m.services_title() }}
/>

<div class="card card-body max-w-3xl">
	<ServiceForm
		action="?/save"
		submitLabel={m.common_save()}
		currency={data.company.currency}
		categories={data.categories}
		initial={{
			name: service.name,
			category: service.category,
			price: minorToInput(service.priceMinor, data.company.currency),
			durationMinutes: String(service.durationMinutes),
			bufferMinutes: String(service.bufferMinutes)
		}}
		values={form?.values}
		errors={form?.errors}
	/>
</div>

<form
	method="POST"
	action="?/setActive"
	class="mt-6"
	use:enhance={async ({ cancel }) => {
		if (!service.isActive) return;
		const confirmed = await ask({
			title: m.services_deactivate_confirm({ name: service.name }),
			message: m.services_deactivate_confirm_detail(),
			confirmLabel: m.services_deactivate()
		});
		if (!confirmed) cancel();
	}}
>
	<input type="hidden" name="isActive" value={service.isActive ? 'false' : 'true'} />
	<button type="submit" class={service.isActive ? 'btn btn-danger' : 'btn btn-secondary'}>
		{service.isActive ? m.services_deactivate() : m.services_reactivate()}
	</button>
</form>
