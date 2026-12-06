CREATE TABLE `barcodes` (
	`code` text PRIMARY KEY NOT NULL,
	`presentation_id` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`active` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `kv` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `offline_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`full_name` text NOT NULL,
	`active` integer NOT NULL,
	`pin_hash` text,
	`roles` text NOT NULL,
	`permissions` text NOT NULL,
	`max_discount_percent` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `offline_users_username_unique` ON `offline_users` (`username`);--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`device_sequence` integer NOT NULL,
	`user_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`operation_type` text NOT NULL,
	`schema_version` integer NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`error_code` text,
	`response` text,
	`synced_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `outbox_device_sequence_unique` ON `outbox` (`device_sequence`);--> statement-breakpoint
CREATE INDEX `outbox_status` ON `outbox` (`status`,`device_sequence`);--> statement-breakpoint
CREATE TABLE `presentations` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`factor_to_base` text NOT NULL,
	`is_base` integer NOT NULL,
	`sale_enabled` integer NOT NULL,
	`sale_price` text NOT NULL,
	`active` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `presentations_product` ON `presentations` (`product_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`internal_code` text NOT NULL,
	`name` text NOT NULL,
	`search_text` text NOT NULL,
	`category_id` text,
	`base_unit_code` text NOT NULL,
	`controls_inventory` integer NOT NULL,
	`image_url` text,
	`active` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `products_internal_code` ON `products` (`internal_code`);--> statement-breakpoint
CREATE INDEX `products_search` ON `products` (`search_text`);--> statement-breakpoint
CREATE TABLE `units` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`abbreviation` text NOT NULL,
	`allows_fraction` integer NOT NULL,
	`decimal_precision` integer NOT NULL
);
