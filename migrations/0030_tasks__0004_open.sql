-- Open tasks are read on every page and for the count in the side bar, without looking at those done.
CREATE INDEX tasks_open ON tasks (seq) WHERE deleted_at IS NULL AND data ->> 'column' <> 'done';
