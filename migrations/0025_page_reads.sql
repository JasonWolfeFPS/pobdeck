-- The history can be narrowed to the owner or to agents, or to one kind of thing, without reading
-- all of it.
CREATE INDEX activity_via ON activity (json_extract(actor, '$.via'), seq);
CREATE INDEX changes_type ON changes (record_type, activity_id);
-- The trash is listed newest first, without reading what is not in it.
CREATE INDEX comments_trash ON comments (deleted_at) WHERE deleted_at IS NOT NULL;
