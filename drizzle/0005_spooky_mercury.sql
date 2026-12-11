PRAGMA foreign_keys=OFF;--> statement-breakpoint
PRAGMA defer_foreign_keys = ON;
CREATE TABLE `__new_sync_session` (
	`id` integer PRIMARY KEY NOT NULL,
	`master_id` text NOT NULL,
	`timestamp` integer NOT NULL,
	`song_id` text,
	`version_id` text,
	FOREIGN KEY (`master_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`song_id`) REFERENCES `song`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `song_version`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_sync_session`("id", "master_id", "timestamp", "song_id", "version_id") SELECT "id", "master_id", "timestamp", "song_id", "version_id" FROM `sync_session`;--> statement-breakpoint
DROP TABLE `sync_session`;--> statement-breakpoint
ALTER TABLE `__new_sync_session` RENAME TO `sync_session`;--> statement-breakpoint
PRAGMA defer_foreign_keys = off;
PRAGMA foreign_keys=ON;