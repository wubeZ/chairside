<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';

	const notFound = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{notFound ? m.error_not_found_title() : m.error_generic_title()} - {m.app_name()}</title>
</svelte:head>

<main class="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-3 px-6">
	<p class="text-sm font-semibold text-accent-700">{m.app_name()}</p>
	<h1 class="page-title">{notFound ? m.error_not_found_title() : m.error_generic_title()}</h1>
	<p class="text-neutral-700">{notFound ? m.error_not_found_body() : m.error_generic_body()}</p>
	<p><a class="link" href={resolve('/')}>{m.error_go_home()}</a></p>
</main>
