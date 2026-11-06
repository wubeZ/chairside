import type { SubmitFunction } from '$app/forms';

/** For edit forms: after saving, keep what's on screen rather than resetting the inputs. */
export const keepValues: SubmitFunction =
	() =>
	({ update }) =>
		update({ reset: false });
