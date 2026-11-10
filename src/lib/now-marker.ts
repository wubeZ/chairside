/**
 * Where the "now" divider goes in a day's list of appointments, in start order: before the
 * first one that isn't over yet, or after the last if all are over.
 */
export function nowIndexIn(cards: { endMinute: number }[], minute: number): number {
	const index = cards.findIndex((card) => card.endMinute > minute);
	return index === -1 ? cards.length : index;
}
