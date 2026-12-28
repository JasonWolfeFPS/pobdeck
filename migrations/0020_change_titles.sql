-- Stores the shortened title of each changed record at write time, so listing activity does not
-- need to read and parse full `after` snapshots. Older rows keep NULL and fall back to `after`.
ALTER TABLE changes ADD COLUMN title TEXT;
