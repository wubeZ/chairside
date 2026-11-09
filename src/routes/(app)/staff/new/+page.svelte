<script lang="ts">
	import { resolve } from '$app/paths';
	import StaffProfileForm from '#lib/components/StaffProfileForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.staff_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.staff_new_title()}
	back={{ href: resolve('/(app)/staff'), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<StaffProfileForm
		submitLabel={m.staff_create()}
		initial={{ name: '', title: '', email: '', phone: '' }}
		values={form?.values}
		errors={form?.errors}
	/>
</div>
