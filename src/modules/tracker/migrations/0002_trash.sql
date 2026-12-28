-- deck_overview counts what is in the trash, without reading every item.
CREATE INDEX tracked_items_trash ON tracked_items (deleted_at) WHERE deleted_at IS NOT NULL;
