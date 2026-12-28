-- Partial trash indexes for the 15 listed tables that lacked them (notes and widgets already have
-- notes_trash and widgets_trash), plus partial indexes for waiting comments and tasks done today.

CREATE INDEX IF NOT EXISTS settings_trash ON settings (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS dashboards_trash ON dashboards (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS themes_trash ON themes (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS comments_trash ON comments (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_trash ON tasks (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS task_columns_trash ON task_columns (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS task_categories_trash ON task_categories (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS habits_trash ON habits (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS habit_check_ins_trash ON habit_check_ins (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS tracked_items_trash ON tracked_items (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS images_trash ON images (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS note_tags_trash ON note_tags (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS calendar_events_trash ON calendar_events (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS calendar_feeds_trash ON calendar_feeds (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS live_sources_trash ON live_sources (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS comments_waiting
  ON comments (seq)
  WHERE deleted_at IS NULL AND data ->> 'waiting';

CREATE INDEX IF NOT EXISTS tasks_completed_on
  ON tasks (data ->> 'column', data ->> 'completedOn')
  WHERE deleted_at IS NULL AND data ->> 'completedOn' IS NOT NULL;
