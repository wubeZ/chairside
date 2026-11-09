export type ToastMessage = { id: number; text: string };

const VISIBLE_MS = 4000;

let nextId = 0;

/** Short confirmations, such as "Changes saved.", shown by the Toaster in the root layout. */
export const toasts = $state<ToastMessage[]>([]);

export function dismissToast(id: number) {
	const index = toasts.findIndex((toast) => toast.id === id);
	if (index !== -1) toasts.splice(index, 1);
}

export function showToast(text: string) {
	const id = ++nextId;
	toasts.push({ id, text });
	setTimeout(() => dismissToast(id), VISIBLE_MS);
}
