-- deck_overview counts what is in the trash, without reading every check-in.
CREATE INDEX habit_check_ins_trash ON habit_check_ins (deleted_at) WHERE deleted_at IS NOT NULL;
