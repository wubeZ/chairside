<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<div class="flex min-h-screen flex-col items-center bg-neutral-50 px-4 py-12">
	<header class="mb-6">
		<p class="text-lg font-semibold text-accent-700">{m.app_name()}</p>
	</header>
	<main class="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
		{@render children()}
	</main>
</div>
