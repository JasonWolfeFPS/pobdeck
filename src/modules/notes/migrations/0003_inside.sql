-- The notes inside a note, found without reading every other note.
CREATE INDEX notes_inside ON notes (data ->> 'parent', id) WHERE deleted_at IS NULL;
