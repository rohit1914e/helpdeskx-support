import { Client } from "pg";
import { rmSync } from "node:fs";
import path from "node:path";
import { siblingDatabaseUrl } from "../db-url";

/** Empty tables and stored files before every run. (Migrations are applied by the web server command.) */
export default async function globalSetup() {
  const client = new Client({ connectionString: siblingDatabaseUrl("E2E_DATABASE_URL", "_e2e") });
  await client.connect();
  await client.query(
    `TRUNCATE "Notification","EmailMessage","SavedView","TicketEvent","Attachment","Message","TicketTag","Tag","Ticket","SlaPolicy","Invitation","Membership","Session","Workspace","User","RateLimit" CASCADE`,
  );
  await client.end();
  rmSync(path.resolve("test-results/e2e-storage"), { recursive: true, force: true });
}
