<script lang="ts">
	import { resolve } from '$app/paths';
	import ClientForm from '#lib/components/ClientForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.clients_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.clients_new_title()}
	back={{ href: resolve('/(app)/clients'), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<ClientForm
		submitLabel={m.clients_create()}
		initial={{ firstName: '', lastName: '', email: '', phone: '', preferences: '', allergies: '' }}
		values={form?.values}
		errors={form?.errors}
	/>
</div>
