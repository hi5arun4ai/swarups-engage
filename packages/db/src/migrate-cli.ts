import { migrate } from "./migrate.ts";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error("MIGRATION_DATABASE_URL is not set (owner connection string)");
  process.exit(1);
}
migrate(url, process.env.MIGRATIONS_DIR || undefined).catch((err) => {
  console.error(err);
  process.exit(1);
});
