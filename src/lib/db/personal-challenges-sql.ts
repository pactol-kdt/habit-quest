/** Schema revision 18. Additive. Existing saves gain no rows until a player creates a challenge. */
export const PERSONAL_CHALLENGES_SQL = `
CREATE TABLE IF NOT EXISTS personal_challenges (
  id VARCHAR(64) PRIMARY KEY NOT NULL,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(300) NOT NULL DEFAULT '',
  kind VARCHAR(32) NOT NULL,
  habit_ids JSONB NOT NULL,
  target INTEGER NOT NULL,
  unit VARCHAR(40) NOT NULL DEFAULT '',
  start_date VARCHAR(10) NOT NULL,
  end_date VARCHAR(10) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  cancelled_at VARCHAR(40),
  settled_at VARCHAR(40),
  settled_progress INTEGER,
  settled_outcome VARCHAR(16),
  habit_labels JSONB NOT NULL,
  template_key VARCHAR(32),
  revision INTEGER NOT NULL,
  CONSTRAINT personal_challenges_target_positive CHECK (target > 0),
  CONSTRAINT personal_challenges_dates CHECK (start_date <= end_date),
  CONSTRAINT personal_challenges_kind CHECK (
    kind IN (
      'completion',
      'full-finish',
      'quantity',
      'counter',
      'duration',
      'group',
      'consistency',
      'streak'
    )
  )
)`;

export const PERSONAL_CHALLENGES_USER_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS personal_challenges_user_idx ON personal_challenges (user_id)`;
