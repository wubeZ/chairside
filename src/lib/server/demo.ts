import { fail } from '@sveltejs/kit';
import { DEMO_MODE } from '$app/env/private';

/**
 * For form actions the demo turns off. Returns a 403 failure in the demo, so the action can
 * `return` it before changing anything, and null everywhere else.
 */
export function refuseInDemo() {
	return DEMO_MODE ? fail(403, { demoBlocked: true as const }) : null;
}
