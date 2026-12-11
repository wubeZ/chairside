/** The choices salons get for how long before an appointment its reminder email goes out. */
export const REMINDER_HOURS = [2, 24, 48] as const;

export type ReminderHours = (typeof REMINDER_HOURS)[number];

export function isReminderHours(value: number): value is ReminderHours {
	return (REMINDER_HOURS as readonly number[]).includes(value);
}
