/** The choices on the online booking settings page. The database defaults are among them. */
export const BOOKING_NOTICE_MINUTES = [0, 60, 120, 240, 1440, 2880] as const;
export const BOOKING_WINDOW_DAYS = [7, 14, 28, 60, 90, 180] as const;
export const BOOKING_CUTOFF_HOURS = [0, 2, 12, 24, 48] as const;
