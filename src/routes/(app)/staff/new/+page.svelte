<script lang="ts">
	import { resolve } from '$app/paths';
	import StaffProfileForm from '#lib/components/StaffProfileForm.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>{m.staff_new_title()} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/staff')}>{m.common_cancel()}</a>
</p>
<h1 class="page-title mb-4">{m.staff_new_title()}</h1>

<StaffProfileForm
	submitLabel={m.staff_create()}
	initial={{ name: '', title: '', email: '', phone: '' }}
	values={form?.values}
	errors={form?.errors}
/>
