/**
 * A description that is safe to log: the error's type and database code only. Error messages
 * and stacks are excluded because Drizzle puts query parameters in them, which can include
 * client details.
 */
export function describeError(error: unknown): string {
	if (!(error instanceof Error)) return 'Unknown error';

	const cause = error.cause as { code?: unknown } | undefined;
	const code = typeof cause?.code === 'string' ? cause.code : undefined;
	return code ? `${error.name} (database code ${code})` : error.name;
}
