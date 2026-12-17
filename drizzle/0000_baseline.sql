CREATE TABLE IF NOT EXISTS `daily_stats` (
	`userId` text NOT NULL,
	`date` text NOT NULL,
	`deviceId` text NOT NULL,
	`reviewed` integer NOT NULL,
	`learned` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	PRIMARY KEY(`userId`, `date`, `deviceId`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `review_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` text NOT NULL,
	`clientId` text NOT NULL,
	`word` text NOT NULL,
	`quality` integer NOT NULL,
	`mode` text NOT NULL,
	`isNew` integer NOT NULL,
	`ts` integer NOT NULL,
	UNIQUE(`userId`, `clientId`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_events_user_ts` ON `review_events` (`userId`,`ts`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `reviews` (
	`userId` text NOT NULL,
	`word` text NOT NULL,
	`ease` real NOT NULL,
	`interval` integer NOT NULL,
	`due` integer NOT NULL,
	`reps` integer NOT NULL,
	`lapses` integer NOT NULL,
	`last` integer NOT NULL,
	`device` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`userId`, `word`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_reviews_due` ON `reviews` (`userId`,`due`);