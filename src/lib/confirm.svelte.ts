/** What the confirm dialog asks. `danger` marks actions that delete or remove something. */
export type ConfirmRequest = {
	title: string;
	message?: string;
	confirmLabel: string;
	dismissLabel?: string;
	danger?: boolean;
};

type Pending = ConfirmRequest & { resolve: (confirmed: boolean) => void };

/** The open request, shown by the one ConfirmDialog in the app layout. */
export const confirmState = $state<{ current: Pending | null }>({ current: null });

/** Asks the user to confirm, in the app's own dialog. Resolves false if they back out. */
export function ask(request: ConfirmRequest): Promise<boolean> {
	confirmState.current?.resolve(false);
	return new Promise((resolve) => {
		confirmState.current = { ...request, resolve };
	});
}

export function settle(confirmed: boolean) {
	const pending = confirmState.current;
	confirmState.current = null;
	pending?.resolve(confirmed);
}
