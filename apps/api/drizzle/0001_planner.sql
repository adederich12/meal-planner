CREATE TABLE `meal_plan_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`slot` text NOT NULL,
	`recipe_id` text,
	`label` text,
	`servings` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "meal_plan_entries_slot_check" CHECK("meal_plan_entries"."slot" IN ('breakfast', 'lunch', 'dinner', 'snack')),
	CONSTRAINT "meal_plan_entries_date_check" CHECK("meal_plan_entries"."date" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "meal_plan_entries_target_check" CHECK("meal_plan_entries"."recipe_id" IS NOT NULL OR ("meal_plan_entries"."label" IS NOT NULL AND "meal_plan_entries"."label" <> '')),
	CONSTRAINT "meal_plan_entries_servings_check" CHECK("meal_plan_entries"."servings" IS NULL OR "meal_plan_entries"."servings" BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE INDEX `meal_plan_entries_date_idx` ON `meal_plan_entries` (`date`,`slot`,`sort_order`);--> statement-breakpoint
CREATE INDEX `meal_plan_entries_recipe_idx` ON `meal_plan_entries` (`recipe_id`);