<script lang="ts">
	import { resolve } from '$app/paths';
	import ClientForm from '#lib/components/ClientForm.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const name = $derived(`${data.client.firstName} ${data.client.lastName}`.trim());
</script>

<svelte:head>
	<title>{m.clients_edit_title({ name })} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/clients/[id]', { id: data.client.id })}>
		{m.common_cancel()}
	</a>
</p>
<h1 class="page-title mb-4">{m.clients_edit_title({ name })}</h1>

<ClientForm
	submitLabel={m.common_save()}
	initial={data.client}
	values={form?.values}
	errors={form?.errors}
/>
