CREATE TABLE `returns` (
	`id` text PRIMARY KEY NOT NULL,
	`folio` text NOT NULL,
	`sale_id` text NOT NULL,
	`sale_folio` text NOT NULL,
	`user_name` text NOT NULL,
	`created_at` text NOT NULL,
	`reason` text NOT NULL,
	`lines` text NOT NULL,
	`total_amount` text NOT NULL,
	`cash_amount` text NOT NULL,
	`credit_amount` text NOT NULL,
	`voucher_id` text,
	`voucher_folio` text,
	`voucher_expires_at` text,
	`offline` integer NOT NULL,
	`status` text,
	`voucher_status` text,
	`printed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `returns_folio_unique` ON `returns` (`folio`);--> statement-breakpoint
CREATE INDEX `returns_sale` ON `returns` (`sale_id`);--> statement-breakpoint
CREATE INDEX `returns_created` ON `returns` (`created_at`);