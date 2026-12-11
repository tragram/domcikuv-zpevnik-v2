PRAGMA foreign_keys = OFF;
PRAGMA defer_foreign_keys = ON;

-- 1. Update the parent 'song' table
UPDATE song SET 
  id = LOWER(id),
  current_version_id = LOWER(current_version_id),
  current_illustration_id = LOWER(current_illustration_id);

-- 2. Update 'song_version' references
UPDATE song_version SET 
  id = LOWER(id),
  song_id = LOWER(song_id),
  parent_id = LOWER(parent_id),
  import_id = LOWER(import_id);

-- 3. Update 'song_import'
UPDATE song_import SET 
  id = LOWER(id);

-- 4. Update 'illustration_prompt'
UPDATE illustration_prompt SET 
  id = LOWER(id),
  song_id = LOWER(song_id);

-- 5. Update 'song_illustration'
UPDATE song_illustration SET 
  id = LOWER(id),
  song_id = LOWER(song_id),
  prompt_id = LOWER(prompt_id);

PRAGMA defer_foreign_keys = off;
PRAGMA foreign_keys=ON;