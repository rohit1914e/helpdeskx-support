// Tests always use the dedicated test database, never the dev database,
// and write attachments to a throwaway directory.
import os from "node:os";
import path from "node:path";
import { siblingDatabaseUrl } from "./db-url";

process.env.DATABASE_URL = siblingDatabaseUrl("TEST_DATABASE_URL", "_test");
process.env.STORAGE_DIR = path.join(os.tmpdir(), "helpdeskx-test-uploads");
process.env.SMTP_URL = "";
export {};
