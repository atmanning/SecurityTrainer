import pg from 'pg';

pg.types.setTypeParser(20, Number); // bigint ids and counts
if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL to a PostgreSQL connection string.');
  process.exit(1);
}
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
export const query = (text, values) => pool.query(text, values).then((r) => r.rows);
export const one = async (text, values) => (await query(text, values))[0];

export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS classes (
      id bigserial PRIMARY KEY, name text NOT NULL, join_code text NOT NULL UNIQUE,
      teacher_id bigint, open boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS users (
      id bigserial PRIMARY KEY, role text NOT NULL CHECK (role IN ('student','teacher')),
      username text NOT NULL UNIQUE, name text NOT NULL, password text NOT NULL,
      class_id bigint REFERENCES classes(id), time_mult real NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS sessions (
      token text PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL);
    CREATE TABLE IF NOT EXISTS checkpoints (
      id bigserial PRIMARY KEY, class_id bigint NOT NULL REFERENCES classes(id), title text NOT NULL, code text NOT NULL,
      modules int[] NOT NULL, level int NOT NULL, minutes int NOT NULL, network text,
      starts_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz);
    CREATE TABLE IF NOT EXISTS checkpoint_joins (
      checkpoint_id bigint NOT NULL REFERENCES checkpoints(id) ON DELETE CASCADE, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (checkpoint_id, user_id));
    CREATE TABLE IF NOT EXISTS attempts (
      id bigserial PRIMARY KEY, user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      module int NOT NULL, level int NOT NULL, checkpoint_id bigint REFERENCES checkpoints(id) ON DELETE CASCADE,
      view jsonb NOT NULL, secret jsonb NOT NULL, seed bigint NOT NULL,
      answer jsonb, notes jsonb, followups jsonb, step int NOT NULL DEFAULT 0, step_ends timestamptz,
      task_score real, follow_score real, score int, away int NOT NULL DEFAULT 0,
      started_at timestamptz NOT NULL DEFAULT now(), deadline timestamptz NOT NULL,
      submitted_at timestamptz, finished_at timestamptz);
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_practice ON attempts (user_id, module) WHERE checkpoint_id IS NULL AND finished_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS one_checkpoint_try ON attempts (user_id, checkpoint_id, module) WHERE checkpoint_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS attempts_by_user ON attempts (user_id, module, started_at);
  `);
}
