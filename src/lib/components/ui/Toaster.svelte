<script lang="ts">
	import { CircleCheck, X } from '@lucide/svelte';
	import { dismissToast, toasts } from '#lib/toast.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
</script>

<!-- Always present, so screen readers announce each message as it's added. -->
<div
	role="status"
	aria-live="polite"
	class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end"
>
	{#each toasts as toast (toast.id)}
		<div
			class="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-fg shadow-lg"
		>
			<CircleCheck class="size-5 shrink-0 text-success" aria-hidden="true" />
			<p class="flex-1">{toast.text}</p>
			{#if toast.action}
				{@const action = toast.action}
				<button
					type="button"
					class="btn btn-secondary btn-sm min-h-8"
					onclick={() => {
						dismissToast(toast.id);
						action.run();
					}}
				>
					{action.label}
				</button>
			{/if}
			<button
				type="button"
				class="btn btn-ghost btn-sm -mr-2 min-h-8 px-2"
				onclick={() => dismissToast(toast.id)}
			>
				<X class="size-4" aria-hidden="true" />
				<span class="sr-only">{m.toast_dismiss()}</span>
			</button>
		</div>
	{/each}
</div>
