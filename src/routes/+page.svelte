<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.app_name()}</title>
</svelte:head>

<main class="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
	<h1 class="text-3xl font-semibold tracking-tight text-accent-700">{m.app_name()}</h1>
	<p class="text-lg text-neutral-700">{m.home_tagline()}</p>
	<p class="text-sm text-neutral-600">{m.home_status()}</p>
</main>
