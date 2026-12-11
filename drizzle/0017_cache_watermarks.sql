CREATE TABLE `cache_watermark` (
	`name` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL
);
--> statement-breakpoint
-- Versions only grow, and restart above any earlier value (epoch ms) if a row
-- is lost, so a KV key can never be reused for different data.
INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000), ('songbooks', unixepoch() * 1000);
--> statement-breakpoint
CREATE TRIGGER song_insert_bumps_catalog AFTER INSERT ON song
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_update_bumps_catalog AFTER UPDATE ON song
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_delete_bumps_catalog AFTER DELETE ON song
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_version_insert_bumps_catalog AFTER INSERT ON song_version
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_version_update_bumps_catalog AFTER UPDATE ON song_version
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_version_delete_bumps_catalog AFTER DELETE ON song_version
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_submission_insert_bumps_catalog AFTER INSERT ON song_submission
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_submission_update_bumps_catalog AFTER UPDATE ON song_submission
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_submission_delete_bumps_catalog AFTER DELETE ON song_submission
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_import_insert_bumps_catalog AFTER INSERT ON song_import
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_import_update_bumps_catalog AFTER UPDATE ON song_import
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_import_delete_bumps_catalog AFTER DELETE ON song_import
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_illustration_insert_bumps_catalog AFTER INSERT ON song_illustration
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_illustration_update_bumps_catalog AFTER UPDATE ON song_illustration
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER song_illustration_delete_bumps_catalog AFTER DELETE ON song_illustration
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('catalog', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER favorites_insert_bumps_songbooks AFTER INSERT ON favorites
WHEN EXISTS (SELECT 1 FROM user WHERE id = NEW.user_id AND is_favorites_public)
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER favorites_delete_bumps_songbooks AFTER DELETE ON favorites
WHEN EXISTS (SELECT 1 FROM user WHERE id = OLD.user_id AND is_favorites_public)
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER favorites_update_bumps_songbooks AFTER UPDATE OF user_id, song_id ON favorites
WHEN EXISTS (SELECT 1 FROM user WHERE id = OLD.user_id AND is_favorites_public) OR EXISTS (SELECT 1 FROM user WHERE id = NEW.user_id AND is_favorites_public)
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER user_insert_bumps_songbooks AFTER INSERT ON user
WHEN NEW.is_favorites_public
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER user_update_bumps_songbooks AFTER UPDATE ON user
WHEN (OLD.is_favorites_public OR NEW.is_favorites_public) AND (OLD.is_favorites_public IS NOT NEW.is_favorites_public OR OLD.name IS NOT NEW.name OR OLD.nickname IS NOT NEW.nickname OR OLD.image IS NOT NEW.image)
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
--> statement-breakpoint
CREATE TRIGGER user_delete_bumps_songbooks AFTER DELETE ON user
WHEN OLD.is_favorites_public
BEGIN
 INSERT INTO cache_watermark (name, version) VALUES ('songbooks', unixepoch() * 1000)
 ON CONFLICT(name) DO UPDATE SET version = max(version + 1, unixepoch() * 1000);
END;
