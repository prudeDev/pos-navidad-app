CREATE TABLE `sales` (
	`id` text PRIMARY KEY NOT NULL,
	`folio` text NOT NULL,
	`user_id` text NOT NULL,
	`user_name` text NOT NULL,
	`cash_session_id` text NOT NULL,
	`created_at` text NOT NULL,
	`total` text NOT NULL,
	`cash_change` text,
	`has_transfer` integer NOT NULL,
	`item_count` integer NOT NULL,
	`offline_elapsed_minutes` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_folio_unique` ON `sales` (`folio`);--> statement-breakpoint
CREATE INDEX `sales_created` ON `sales` (`created_at`);