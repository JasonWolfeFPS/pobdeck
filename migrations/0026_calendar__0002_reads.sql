-- A few days are read without going through every event. Those that repeat can be from any time.
CREATE INDEX calendar_events_ends ON calendar_events (data ->> 'endDate') WHERE deleted_at IS NULL;
CREATE INDEX calendar_events_repeats ON calendar_events (data ->> 'date')
  WHERE deleted_at IS NULL AND data ->> 'repeat' IS NOT NULL;
CREATE INDEX calendar_events_trash ON calendar_events (deleted_at) WHERE deleted_at IS NOT NULL;
