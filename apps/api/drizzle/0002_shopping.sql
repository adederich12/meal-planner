CREATE TABLE `shopping_extras` (
	`id` text PRIMARY KEY NOT NULL,
	`week_start` text NOT NULL,
	`text` text NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`bought_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "shopping_extras_category_check" CHECK("shopping_extras"."category" IN ('produce', 'bakery', 'meat', 'seafood', 'dairy', 'pantry', 'spices', 'frozen', 'beverages', 'other')),
	CONSTRAINT "shopping_extras_text_check" CHECK(length(trim("shopping_extras"."text")) > 0)
);
--> statement-breakpoint
CREATE INDEX `shopping_extras_week_idx` ON `shopping_extras` (`week_start`,`created_at`);--> statement-breakpoint
CREATE TABLE `shopping_marks` (
	`week_start` text NOT NULL,
	`ingredient_id` text NOT NULL,
	`mark` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`week_start`, `ingredient_id`),
	FOREIGN KEY (`ingredient_id`) REFERENCES `ingredients`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "shopping_marks_mark_check" CHECK("shopping_marks"."mark" IN ('bought', 'have'))
);
