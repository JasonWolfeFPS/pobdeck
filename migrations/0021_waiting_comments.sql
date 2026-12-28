-- deck_overview and the page ask for the comments that wait every time they load.
CREATE INDEX comments_waiting ON comments (seq) WHERE deleted_at IS NULL AND data ->> 'waiting';
