/** Dragged appointments land on quarter hours, like the slots on the day view. */
export const SNAP_MINUTES = 15;

/**
 * Where an appointment lands after being dragged `deltaPx` from `originMinute`: on a quarter
 * hour, and kept inside the visible day so it can't be dropped off the grid.
 */
export function snapMinute(
	originMinute: number,
	deltaPx: number,
	pixelsPerMinute: number,
	bounds: { first: number; last: number }
): number {
	const raw = originMinute + deltaPx / pixelsPerMinute;
	const snapped = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES;
	return Math.min(Math.max(snapped, bounds.first), bounds.last);
}

/** Minutes since midnight as the HH:MM the booking form uses. */
export function toTime(minute: number): string {
	const hours = String(Math.floor(minute / 60)).padStart(2, '0');
	const minutes = String(minute % 60).padStart(2, '0');
	return `${hours}:${minutes}`;
}
