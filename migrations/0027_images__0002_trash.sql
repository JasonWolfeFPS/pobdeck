-- The trash is listed newest first, without reading what is not in it.
CREATE INDEX images_trash ON images (deleted_at) WHERE deleted_at IS NOT NULL;
