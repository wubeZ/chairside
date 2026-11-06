<script lang="ts">
	import { resolve } from '$app/paths';
	import ClientForm from '#lib/components/ClientForm.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.clients_new_title()} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/clients')}>{m.common_cancel()}</a>
</p>
<h1 class="page-title mb-4">{m.clients_new_title()}</h1>

<ClientForm
	submitLabel={m.clients_create()}
	initial={{ firstName: '', lastName: '', email: '', phone: '', preferences: '', allergies: '' }}
	values={form?.values}
	errors={form?.errors}
/>
