/** The number of stylist colours in `layout.css`. Stylists past the eighth reuse them in order. */
export const STYLIST_COLORS = 8;

/** The class that sets `--stylist` for a stylist's colour index. */
export function stylistClass(colorIndex: number): string {
	return `stylist-${(colorIndex % STYLIST_COLORS) + 1}`;
}
