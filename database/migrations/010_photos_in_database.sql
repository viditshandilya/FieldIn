-- FieldIn migration 010: store venue photos IN the database instead of on the server's disk.
-- Why: hosts like Render wipe the disk on every deploy, so photo files vanished while their database rows stayed,
-- which showed as broken images. The database is backed up and survives redeploys, so photos now live there.
ALTER TABLE venue_images ADD COLUMN IF NOT EXISTS data  bytea;   -- full photo, WebP, max 1600px
ALTER TABLE venue_images ADD COLUMN IF NOT EXISTS thumb bytea;   -- 480px thumbnail for cards and lists (about 10x smaller)
-- Rows with data IS NULL are old disk-era photos. The server imports them on startup if the file still exists, otherwise removes them.
CREATE INDEX IF NOT EXISTS venue_images_legacy_idx ON venue_images (id) WHERE data IS NULL;
