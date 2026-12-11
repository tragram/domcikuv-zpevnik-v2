ALTER TABLE `favorites` ADD `pinned_version_id` text REFERENCES song_version(id);--> statement-breakpoint
ALTER TABLE `favorites` ADD `key_index` integer;--> statement-breakpoint
ALTER TABLE `favorites` ADD `capo` integer;