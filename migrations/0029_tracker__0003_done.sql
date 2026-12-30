-- Done items are listed most recent first, without sorting all of them.
CREATE INDEX tracked_items_done ON tracked_items (data ->> 'status', data ->> 'doneAt')
  WHERE deleted_at IS NULL;
