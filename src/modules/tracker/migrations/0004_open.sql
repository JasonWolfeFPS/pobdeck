-- Open items are read without looking at those done.
CREATE INDEX tracked_items_open ON tracked_items (seq)
  WHERE deleted_at IS NULL AND data ->> 'status' <> 'done';
