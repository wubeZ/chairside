<script lang="ts">
	import { resolve } from '$app/paths';
	import ClientForm from '#lib/components/ClientForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const name = $derived(`${data.client.firstName} ${data.client.lastName}`.trim());
</script>

<svelte:head>
	<title>{m.clients_edit_title({ name })} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.clients_edit_title({ name })}
	back={{ href: resolve('/(app)/clients/[id]', { id: data.client.id }), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<ClientForm
		submitLabel={m.common_save()}
		initial={data.client}
		values={form?.values}
		errors={form?.errors}
	/>
</div>
