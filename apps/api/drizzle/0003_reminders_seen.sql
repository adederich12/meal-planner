CREATE TABLE `reminders_seen` (
	`week_start` text NOT NULL,
	`title` text NOT NULL,
	`completed` integer NOT NULL,
	PRIMARY KEY(`week_start`, `title`),
	CONSTRAINT "reminders_seen_completed_check" CHECK("reminders_seen"."completed" IN (0, 1))
);
