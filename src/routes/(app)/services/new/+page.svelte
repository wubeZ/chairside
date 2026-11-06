<script lang="ts">
	import { resolve } from '$app/paths';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.services_new_title()} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/services')}>{m.common_cancel()}</a>
</p>
<h1 class="page-title mb-4">{m.services_new_title()}</h1>

<ServiceForm
	submitLabel={m.services_create()}
	currency={data.company.currency}
	categories={data.categories}
	initial={{ name: '', category: '', price: '', durationMinutes: '30' }}
	values={form?.values}
	errors={form?.errors}
/>
