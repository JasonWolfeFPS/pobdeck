-- deck_overview counts the tasks in the trash, and those done today, without reading every task.
CREATE INDEX tasks_trash ON tasks (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX tasks_completed_on ON tasks (data ->> 'column', data ->> 'completedOn')
  WHERE deleted_at IS NULL AND data ->> 'completedOn' IS NOT NULL;
