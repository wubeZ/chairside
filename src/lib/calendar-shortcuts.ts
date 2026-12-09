/** What a calendar keyboard shortcut does. */
export type ShortcutAction = 'new' | 'today' | 'previous' | 'next' | 'day' | 'week' | 'help';

const KEYS: Record<string, ShortcutAction> = {
	n: 'new',
	t: 'today',
	ArrowLeft: 'previous',
	ArrowRight: 'next',
	d: 'day',
	w: 'week',
	'?': 'help'
};

export type ShortcutKeyEvent = {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
};

/**
 * The shortcut a key press asks for, or null. Typing in a field and key presses with Ctrl, Cmd or
 * Alt never count, so the browser's own shortcuts and the command palette keep working.
 */
export function shortcutFor(event: ShortcutKeyEvent, inField: boolean): ShortcutAction | null {
	if (inField || event.ctrlKey || event.metaKey || event.altKey) return null;
	const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
	return Object.hasOwn(KEYS, key) ? (KEYS[key] ?? null) : null;
}

/** Whether a key press lands somewhere the user types, so it shouldn't trigger a shortcut. */
export function isTypingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	return Boolean(
		target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
	);
}
