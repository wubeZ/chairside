<script lang="ts">
	import { resolve } from '$app/paths';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.services_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.services_new_title()}
	back={{ href: resolve('/(app)/services'), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<ServiceForm
		submitLabel={m.services_create()}
		currency={data.company.currency}
		categories={data.categories}
		initial={{ name: '', category: '', price: '', durationMinutes: '30', bufferMinutes: '0' }}
		values={form?.values}
		errors={form?.errors}
	/>
</div>
