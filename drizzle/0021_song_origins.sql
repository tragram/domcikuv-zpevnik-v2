ALTER TABLE `song_version` ADD `featured_in` text;
--> statement-breakpoint
ALTER TABLE `song_version` ADD `original_song` text;
--> statement-breakpoint
-- Revision snapshots list their fields explicitly, so recreate both writers
-- with the new fields.
DROP TRIGGER song_version_initial_revision;
--> statement-breakpoint
CREATE TRIGGER song_version_initial_revision AFTER INSERT ON song_version
BEGIN
 INSERT INTO song_revision (id, version_id, number, content, status, user_id, approved_by, created_at)
 VALUES (NEW.id || ':' || NEW.revision, NEW.id, NEW.revision,
 json_object('title', NEW.title, 'artist', NEW.artist, 'tags', NEW.tags, 'featuredIn', NEW.featured_in, 'originalSong', NEW.original_song, 'chordpro', NEW.chordpro, 'key', NEW.key,
 'language', NEW.language, 'capo', NEW.capo, 'range', NEW.range, 'startMelody', NEW.start_melody,
 'tempo', NEW.tempo, 'timeSignature', NEW.time_signature, 'youtubeId', NEW.youtube_id,
 'label', NEW.label, 'description', NEW.description),
 NEW.status, coalesce(NEW.edited_by, NEW.user_id), NEW.approved_by, NEW.updated_at);
END;
--> statement-breakpoint
DROP TRIGGER song_version_saved_revision;
--> statement-breakpoint
CREATE TRIGGER song_version_saved_revision AFTER UPDATE ON song_version
BEGIN
 INSERT INTO song_revision (id, version_id, number, content, status, user_id, approved_by, created_at)
 VALUES (NEW.id || ':' || NEW.revision, NEW.id, NEW.revision,
 json_object('title', NEW.title, 'artist', NEW.artist, 'tags', NEW.tags, 'featuredIn', NEW.featured_in, 'originalSong', NEW.original_song, 'chordpro', NEW.chordpro, 'key', NEW.key,
 'language', NEW.language, 'capo', NEW.capo, 'range', NEW.range, 'startMelody', NEW.start_melody,
 'tempo', NEW.tempo, 'timeSignature', NEW.time_signature, 'youtubeId', NEW.youtube_id,
 'label', NEW.label, 'description', NEW.description),
 NEW.status, coalesce(NEW.edited_by, NEW.user_id), NEW.approved_by, NEW.updated_at);
END;
--> statement-breakpoint
-- Older snapshots predate the fields. Give them explicit nulls, so a
-- comparison or restore never sees a missing key where the row holds null.
-- Snapshots are immutable otherwise; the guard is lifted only for this.
DROP TRIGGER song_revision_no_update;
--> statement-breakpoint
UPDATE song_revision SET content = json_set(content, '$.featuredIn', NULL, '$.originalSong', NULL)
WHERE json_type(content, '$.featuredIn') IS NULL;
--> statement-breakpoint
CREATE TRIGGER song_revision_no_update BEFORE UPDATE ON song_revision
BEGIN
 SELECT RAISE(ABORT, 'Revision snapshots are immutable');
END;
