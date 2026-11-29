/**
 * Demo data for local development: one fictional support team with agents,
 * customers and ~45 tickets spread over six weeks. Everything goes through the
 * same service functions the app uses, so timestamps, SLA targets, history,
 * notifications and the email outbox are all real rows.
 *
 *   npm run db:seed        (wipes and refills the database in DATABASE_URL)
 *
 * The demo logins below are for a local demo only.
 */
import "dotenv/config";
import { db } from "../src/lib/db";
import bcrypt from "bcryptjs";
import { createWorkspace } from "../src/lib/workspace";
import { addMessage, assignTicket, changePriority, changeStatus, createTicket, setTags } from "../src/lib/tickets";
import type { Viewer } from "../src/lib/auth";
import type { Priority } from "../src/generated/prisma/enums";

if (process.env.NODE_ENV === "production" && !process.env.SEED_ALLOW_PRODUCTION) {
  throw new Error("Refusing to wipe a production database. Set SEED_ALLOW_PRODUCTION=1 if you really mean it.");
}

export const DEMO_PASSWORD = "helpdeskx-demo-2026";

// Small deterministic PRNG so every seed run produces the same story.
let state = 20261128;
const rand = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const between = (a: number, b: number) => a + rand() * (b - a);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const STAFF = [
  { name: "Meera Iyer", email: "demo@helpdeskx.dev", role: "ADMIN" as const },
  { name: "Arjun Menon", email: "arjun@helpdeskx.dev", role: "AGENT" as const },
  { name: "Lena Fischer", email: "lena@helpdeskx.dev", role: "AGENT" as const },
  { name: "Tomás Ruiz", email: "tomas@helpdeskx.dev", role: "AGENT" as const },
];

const CUSTOMERS = [
  ["Kavya Raman", "kavya.raman@example.com"],
  ["Daniel Okafor", "daniel.okafor@example.com"],
  ["Sofia Marino", "sofia.marino@example.com"],
  ["Harish Pillai", "harish.pillai@example.com"],
  ["Grace Liu", "grace.liu@example.com"],
  ["Omar Haddad", "omar.haddad@example.com"],
  ["Nisha Varghese", "nisha.varghese@example.com"],
  ["Ben Carter", "ben.carter@example.com"],
  ["Aiko Tanaka", "aiko.tanaka@example.com"],
] as const;

type Story = { subject: string; body: string; tags: string[]; priority: Priority; reply: string; note?: string; followUp?: string; file?: "log" | "png" };

const STORIES: Story[] = [
  { subject: "Charged twice for order LC-1182", body: "My card shows two charges of ₹14,999 for the same e-bike battery order. Can you refund one?", tags: ["billing", "refund"], priority: "HIGH", reply: "Sorry about that. I can see two captures on our side too. I've started a refund for the second one; it takes 5 to 7 working days to show on your statement.", note: "Duplicate capture from the payment gateway retry. Logged with finance." },
  { subject: "Rear hub makes a clicking noise after service", body: "Since the last service the rear hub clicks every pedal stroke. It didn't before.", tags: ["service", "hardware"], priority: "NORMAL", reply: "Thanks for the detail. That usually means the freehub pawls weren't greased. Could you bring it in this week? We'll fix it free of charge.", followUp: "Booked for Thursday, thanks." },
  { subject: "Can't log in to the Lumen app", body: "The app says my password is wrong but the reset email never arrives.", tags: ["account"], priority: "HIGH", reply: "I've checked and the reset emails were bouncing because of a typo in your saved address. I've corrected it; please try the reset again.", note: "Customer address had 'gmial'. Fixed manually.", file: "log" },
  { subject: "Battery range dropped to 30 km", body: "My City 500 used to get 70 km on a charge. Now it's barely 30. It's 14 months old.", tags: ["battery", "warranty"], priority: "NORMAL", reply: "That's below what we'd expect at 14 months. Please run the battery health check in the app and send us the screenshot.", followUp: "Here's the screenshot from the health check.", file: "png" },
  { subject: "Delivery date for the Trail X frame", body: "I ordered a Trail X frame three weeks ago and the tracking hasn't moved.", tags: ["shipping"], priority: "LOW", reply: "The frame is held at the regional hub because of a customs check. It should clear in two days; I'll keep an eye on it." },
  { subject: "Invoice needs our company GST number", body: "Please reissue invoice LC-INV-2231 with our GSTIN so we can claim input credit.", tags: ["billing", "invoice"], priority: "NORMAL", reply: "Done. The corrected invoice is attached to your account under Orders. The old one has been voided." },
  { subject: "Display shows error E07", body: "The handlebar display flashes E07 and the motor cuts out.", tags: ["hardware", "motor"], priority: "URGENT", reply: "E07 is a speed-sensor fault. Check the magnet on the rear spoke is within 5 mm of the sensor. If it is, we'll replace the sensor under warranty.", note: "Third E07 this month on batch 24-B. Raise with the supplier." },
  { subject: "Change the shipping address on my order", body: "I'm moving next week. Can the order go to my new address instead?", tags: ["shipping"], priority: "NORMAL", reply: "Updated. Your order will now ship to the new address. You'll get a fresh tracking link once it leaves the warehouse." },
  { subject: "Warranty claim for cracked mudguard", body: "The front mudguard cracked along the mounting point after two months.", tags: ["warranty"], priority: "LOW", reply: "That's covered. A replacement is on its way; no need to send the old one back." },
  { subject: "App crashes when pairing the bike", body: "On Android 15 the app closes as soon as I tap Pair. Tried reinstalling.", tags: ["app", "bug"], priority: "HIGH", reply: "Thanks, we've reproduced it on Android 15. A fix is in review and should be in the next app update this week.", note: "Bluetooth permission prompt regression, see app release 3.8.1." },
  { subject: "Request a test ride", body: "Is there a way to test ride the Cargo Duo before buying?", tags: ["sales"], priority: "LOW", reply: "Yes, our Indiranagar store has a Cargo Duo for test rides. Book a slot at the front desk or reply here with a time." },
  { subject: "Brake pads wearing out fast", body: "I've replaced the brake pads twice in four months. Is that normal?", tags: ["service", "hardware"], priority: "NORMAL", reply: "It's on the high side. Organic pads wear quickly in wet weather; sintered pads last two to three times longer. Want us to fit a set at your next service?" },
  { subject: "Subscription renewed after I cancelled", body: "I cancelled the Care+ plan last month but was charged again today.", tags: ["billing", "refund"], priority: "HIGH", reply: "You're right, the cancellation didn't go through because of a sync error. I've refunded today's charge and confirmed the cancellation.", note: "Care+ cancellation webhook failed on 3 accounts. Engineering ticket open." },
  { subject: "Lost the charger key", body: "I lost the key that unlocks the battery. Can I order a spare?", tags: ["parts"], priority: "LOW", reply: "Yes. Send us the key number printed on the lock and we'll cut a spare. They're ₹450 each." },
  { subject: "Motor cuts out on hills", body: "On steep climbs the assist drops to zero for a second, then comes back.", tags: ["motor", "hardware"], priority: "HIGH", reply: "That sounds like the controller's thermal limit. A firmware update raises the threshold; please update through the app and let us know if it continues.", followUp: "Updated, still happens on the steepest hill near my office." },
];

async function main() {
  await db.$executeRawUnsafe(
    `TRUNCATE "Notification","EmailMessage","SavedView","TicketEvent","Attachment","Message","TicketTag","Tag","Ticket","SlaPolicy","Invitation","Membership","Session","Workspace","User","RateLimit" CASCADE`,
  );
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const staff: (((typeof STAFF)[number]) & { user: Awaited<ReturnType<typeof db.user.create>> })[] = [];
  for (const s of STAFF) staff.push({ ...s, user: await db.user.create({ data: { name: s.name, email: s.email, passwordHash } }) });
  const ws = await createWorkspace(staff[0].user.id, { name: "Lumen Cycles", slug: "lumen-cycles", timezone: "Asia/Kolkata" });
  for (const s of staff.slice(1)) await db.membership.create({ data: { workspaceId: ws.id, userId: s.user.id, role: s.role } });
  const sv = (i: number): Viewer => ({ userId: staff[i].user.id, role: staff[i].role, workspaceId: ws.id });

  const customers = [];
  for (const [name, email] of CUSTOMERS) {
    const user = await db.user.create({ data: { name, email, passwordHash } });
    await db.membership.create({ data: { workspaceId: ws.id, userId: user.id, role: "CUSTOMER" } });
    customers.push({ user, viewer: { userId: user.id, role: "CUSTOMER" as const, workspaceId: ws.id } });
  }

  const now = Date.now();
  const TOTAL = 46;
  for (let i = 0; i < TOTAL; i++) {
    const story = STORIES[i % STORIES.length];
    const customer = i === 0 ? customers[0] : pick(customers);
    // Older tickets first; the last few are from the past day, so the queue has live work.
    const ageDays = i < TOTAL - 8 ? between(2, 42) * (1 - i / TOTAL) + 1.5 : between(0.05, 1.2);
    let t = now - ageDays * DAY;
    const step = (ms: number) => (t = Math.min(t + ms, now - MIN));
    const files =
      story.file === "log"
        ? [{ name: "app-log.txt", bytes: new TextEncoder().encode(`2026-11-0${(i % 9) + 1} 09:14:22 auth: reset email bounced (550 mailbox unavailable)\n`) }]
        : story.file === "png"
          ? [{ name: "battery-health.png", bytes: tinyPng() }]
          : undefined;
    const ticket = await createTicket({
      viewer: customer.viewer,
      subject: i < STORIES.length ? story.subject : `${story.subject} (${["again", "follow-up", "second bike"][i % 3]})`,
      body: story.body,
      files,
      now: new Date(t),
    });
    const agent = 1 + (i % 3);
    const recent = i >= TOTAL - 8;

    step(between(2, 20) * MIN);
    if (story.priority !== "NORMAL") await changePriority({ viewer: sv(0), number: ticket.number, priority: story.priority, now: new Date(t) });
    await setTags({ viewer: sv(agent), number: ticket.number, names: story.tags, now: new Date(t) });

    // A few of the newest tickets are still waiting for anyone to pick them up.
    if (recent && i % 2 === 0) continue;
    await assignTicket({ viewer: sv(0), number: ticket.number, assigneeId: staff[agent].user.id, now: new Date(t) });
    if (story.note) await addMessage({ viewer: sv(agent), number: ticket.number, body: story.note, internal: true, now: new Date(step(between(5, 40) * MIN)) });
    if (recent && i % 3 === 0) continue;

    // Agents differ: Lena answers fast, Tomás is often late.
    const responseHours = agent === 2 ? between(0.1, 1.5) : agent === 3 ? between(1, 14) : between(0.3, 6);
    step(responseHours * HOUR);
    const waitForCustomer = Boolean(story.followUp);
    await addMessage({ viewer: sv(agent), number: ticket.number, body: story.reply, setStatus: waitForCustomer ? "PENDING" : undefined, now: new Date(t) });
    if (recent) continue;

    if (story.followUp) {
      step(between(1, 20) * HOUR);
      await addMessage({ viewer: customer.viewer, number: ticket.number, body: story.followUp, files: story.file === "png" ? [{ name: "health-check.png", bytes: tinyPng() }] : undefined, now: new Date(t) });
      step(between(0.5, 8) * HOUR);
      await addMessage({ viewer: sv(agent), number: ticket.number, body: "Thanks, that helps. We've arranged the fix and will confirm here once it's done.", now: new Date(t) });
    }
    const outcome = rand();
    if (outcome < 0.12) {
      await changeStatus({ viewer: sv(agent), number: ticket.number, to: "ON_HOLD", now: new Date(step(between(1, 6) * HOUR)) });
      continue;
    }
    if (outcome < 0.22) continue; // still open, in progress
    step(between(2, 40) * HOUR);
    await changeStatus({ viewer: sv(agent), number: ticket.number, to: "SOLVED", now: new Date(t) });
    if (outcome > 0.9 && t < now - 2 * DAY) {
      // The customer comes back and the ticket reopens.
      await addMessage({ viewer: customer.viewer, number: ticket.number, body: "Sorry, this is happening again.", now: new Date(step(between(4, 24) * HOUR)) });
      continue;
    }
    if (t < now - 4 * DAY && rand() < 0.6) await changeStatus({ viewer: sv(agent), number: ticket.number, to: "CLOSED", now: new Date(step(3 * DAY)) });
  }

  await db.workspace.update({ where: { id: ws.id }, data: { autoAssign: true } });
  await db.savedView.create({ data: { workspaceId: ws.id, userId: staff[0].user.id, name: "Urgent and high", query: "priority=URGENT" } });
  // Seeded history shouldn't arrive as a wall of unread notifications.
  await db.notification.updateMany({ where: { createdAt: { lt: new Date(now - DAY) } }, data: { readAt: new Date() } });

  const counts = await db.ticket.groupBy({ by: ["status"], _count: { _all: true } });
  console.log("Seeded Lumen Cycles:", Object.fromEntries(counts.map((c) => [c.status, c._count._all])));
  console.log(`Admin: demo@helpdeskx.dev  Agent: arjun@helpdeskx.dev  Customer: kavya.raman@example.com  Password: ${DEMO_PASSWORD}`);
}

/** A valid 1x1 PNG, generated rather than stored. */
function tinyPng(): Uint8Array {
  return Uint8Array.from(
    atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="),
    (c) => c.charCodeAt(0),
  );
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
