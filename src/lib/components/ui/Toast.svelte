<script lang="ts">
	import { untrack } from 'svelte';
	import { showToast } from '#lib/toast.svelte.ts';

	/**
	 * Shows `message` as a toast whenever `source` changes, which is once per form submission.
	 * Pass the page's `form` as `source`, so saving twice shows the message twice.
	 */
	let { message, source }: { message?: string; source: unknown } = $props();

	$effect(() => {
		void source;
		const text = message;
		// Adding a toast reads the toast list. Untracked, so this effect depends only on the form
		// result, and doesn't re-run, and add the toast again, every time the list changes.
		if (text) untrack(() => showToast(text));
	});
</script>
