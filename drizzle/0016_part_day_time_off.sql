ALTER TABLE "staff_time_off" ADD COLUMN "start_time" time;--> statement-breakpoint
ALTER TABLE "staff_time_off" ADD COLUMN "end_time" time;--> statement-breakpoint
ALTER TABLE "staff_time_off" ADD CONSTRAINT "staff_time_off_part_day" CHECK ((start_time is null and end_time is null) or (start_time is not null and end_time is not null and start_date = end_date and end_time > start_time));