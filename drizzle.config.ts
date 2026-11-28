import { defineConfig } from 'drizzle-kit';

const isPg =
  process.env.DATABASE_URL?.startsWith('postgres://') ||
  process.env.DATABASE_URL?.startsWith('postgresql://');

export default defineConfig({
  dialect: isPg ? 'postgresql' : 'sqlite',
  schema: isPg ? './src/db/schema/pg.ts' : './src/db/schema/sqlite.ts',
  out: isPg ? './drizzle/pg' : './drizzle/sqlite',
  dbCredentials: isPg
    ? { url: process.env.DATABASE_URL! }
    : { url: (process.env.DATABASE_URL || 'sqlite:./data/calagobot.db').replace(/^sqlite:/, '') },
});
