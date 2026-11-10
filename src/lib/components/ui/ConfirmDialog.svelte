<script lang="ts">
	import { TriangleAlert } from '@lucide/svelte';
	import { confirmState, settle } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	let dialog = $state<HTMLDialogElement>();
	const request = $derived(confirmState.current);

	// showModal makes the rest of the page inert, traps focus and closes on Escape.
	$effect(() => {
		if (!dialog) return;
		if (request && !dialog.open) {
			// returnValue survives between openings, so Escape would repeat the last answer.
			dialog.returnValue = '';
			dialog.showModal();
		}
		if (!request && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="confirm-title"
	aria-describedby={request?.message ? 'confirm-message' : undefined}
	class="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-border bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
	onclose={() => settle(dialog?.returnValue === 'confirm')}
>
	{#if request}
		<form method="dialog" class="p-6">
			<div class="flex gap-4">
				{#if request.danger}
					<span
						class="flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger"
					>
						<TriangleAlert class="size-5" aria-hidden="true" />
					</span>
				{/if}
				<div class="min-w-0">
					<h2 id="confirm-title" class="text-base font-semibold">{request.title}</h2>
					{#if request.message}
						<p id="confirm-message" class="mt-1.5 text-sm text-fg-muted">{request.message}</p>
					{/if}
				</div>
			</div>
			<div class="mt-6 flex flex-wrap justify-end gap-2">
				<!-- First in the form, so it has focus when the dialog opens: backing out is the safe choice. -->
				<button type="submit" value="dismiss" class="btn btn-secondary">
					{request.dismissLabel ?? m.common_cancel()}
				</button>
				<button
					type="submit"
					value="confirm"
					class={['btn', request.danger ? 'btn-danger' : 'btn-primary']}
				>
					{request.confirmLabel}
				</button>
			</div>
		</form>
	{/if}
</dialog>
