-- Two quick likes could create two entries for one song. The app always changed
-- the older one, so that one holds the person's choices.
DELETE FROM `favorites` WHERE EXISTS (
 SELECT 1 FROM `favorites` AS `older`
 WHERE `older`.`user_id` = `favorites`.`user_id` AND `older`.`song_id` = `favorites`.`song_id` AND `older`.`id` < `favorites`.`id`
);--> statement-breakpoint
DROP INDEX `favorites_user_song`;--> statement-breakpoint
ALTER TABLE `favorites` ADD `changed_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `favorites` ADD `changed_by` text;--> statement-breakpoint
CREATE UNIQUE INDEX `favorites_user_song` ON `favorites` (`user_id`,`song_id`);
