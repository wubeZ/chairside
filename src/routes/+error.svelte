<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Logo from '#lib/components/ui/Logo.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const notFound = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{notFound ? m.error_not_found_title() : m.error_generic_title()} - {m.app_name()}</title>
</svelte:head>

<div class="flex min-h-screen flex-col items-center justify-center bg-canvas px-6">
	<header class="mb-8"><Logo /></header>
	<main class="card w-full max-w-md p-8 text-center">
		<p class="text-sm font-semibold text-fg-muted tabular-nums">{page.status}</p>
		<h1 class="page-title mt-2">
			{notFound ? m.error_not_found_title() : m.error_generic_title()}
		</h1>
		<p class="mt-2 text-sm text-fg-muted">
			{notFound ? m.error_not_found_body() : m.error_generic_body()}
		</p>
		<a class="btn btn-primary mt-6" href={resolve('/')}>{m.error_go_home()}</a>
	</main>
</div>
