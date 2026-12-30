-- Done tasks are listed most recent first, without sorting all of them.
CREATE INDEX tasks_done ON tasks (data ->> 'column', data ->> 'completedAt')
  WHERE deleted_at IS NULL;
