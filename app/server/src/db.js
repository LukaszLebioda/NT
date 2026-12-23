import pg from "pg";

const { Pool } = pg;

// DATABASE_URL comes from the environment; app/server/.env is loaded by the
// `--env-file-if-exists` flag in the package scripts (dev, start, migrate).
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export default pool;
