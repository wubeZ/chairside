/** A button on a toast, such as "Undo". Running it also dismisses the toast. */
export type ToastAction = { label: string; run: () => void };

export type ToastMessage = { id: number; text: string; action?: ToastAction };

const VISIBLE_MS = 4000;
/** A toast with a button stays longer, so there's time to reach it, by keyboard too. */
const VISIBLE_WITH_ACTION_MS = 10_000;

let nextId = 0;

/** Short confirmations, such as "Changes saved.", shown by the Toaster in the root layout. */
export const toasts = $state<ToastMessage[]>([]);

export function dismissToast(id: number) {
	const index = toasts.findIndex((toast) => toast.id === id);
	if (index !== -1) toasts.splice(index, 1);
}

/** Shows a toast and returns its id, for dismissing it early. */
export function showToast(text: string, action?: ToastAction): number {
	const id = ++nextId;
	toasts.push({ id, text, action });
	setTimeout(() => dismissToast(id), action ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS);
	return id;
}
