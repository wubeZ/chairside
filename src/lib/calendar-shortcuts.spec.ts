import { describe, expect, it } from 'vitest';
import { shortcutFor } from './calendar-shortcuts.ts';

const press = (
	key: string,
	modifiers: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}
) => ({
	key,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	...modifiers
});

describe('calendar shortcuts', () => {
	it('maps each key to its action', () => {
		expect(shortcutFor(press('n'), false)).toBe('new');
		expect(shortcutFor(press('t'), false)).toBe('today');
		expect(shortcutFor(press('ArrowLeft'), false)).toBe('previous');
		expect(shortcutFor(press('ArrowRight'), false)).toBe('next');
		expect(shortcutFor(press('d'), false)).toBe('day');
		expect(shortcutFor(press('w'), false)).toBe('week');
		expect(shortcutFor(press('?'), false)).toBe('help');
	});

	it('accepts capital letters, as with Caps Lock on', () => {
		expect(shortcutFor(press('N'), false)).toBe('new');
	});

	it('ignores typing in a field', () => {
		expect(shortcutFor(press('n'), true)).toBeNull();
		expect(shortcutFor(press('ArrowLeft'), true)).toBeNull();
	});

	it('leaves Ctrl, Cmd and Alt combinations to the browser', () => {
		expect(shortcutFor(press('t', { ctrlKey: true }), false)).toBeNull();
		expect(shortcutFor(press('w', { metaKey: true }), false)).toBeNull();
		expect(shortcutFor(press('ArrowLeft', { altKey: true }), false)).toBeNull();
	});

	it('ignores other keys', () => {
		expect(shortcutFor(press('x'), false)).toBeNull();
		expect(shortcutFor(press('Enter'), false)).toBeNull();
		expect(shortcutFor(press('constructor'), false)).toBeNull();
	});
});
