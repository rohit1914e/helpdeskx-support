import { z } from "zod";
import { normalizeTimezone } from "@/lib/timezones";

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: emailSchema,
  password: z.string().min(10, "Use at least 10 characters").max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(128),
});

const isTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const timezoneSchema = z.string().refine(isTimezone, "Choose a valid timezone").transform(normalizeTimezone);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Use at least 3 characters")
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens");

export const workspaceSchema = z.object({
  name: z.string().trim().min(2, "Enter the team or company name").max(80),
  slug: slugSchema,
  timezone: timezoneSchema,
});

export const workspaceSettingsSchema = z.object({
  name: z.string().trim().min(2, "Enter the team or company name").max(80),
  timezone: timezoneSchema,
  autoAssign: z.boolean(),
  portalOpen: z.boolean(),
});

export const prioritySchema = z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]);
export const statusSchema = z.enum(["OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"]);
export const staffRoleSchema = z.enum(["ADMIN", "AGENT"]);

export const subjectSchema = z.string().trim().min(4, "Write a short subject (at least 4 characters)").max(160);
export const bodySchema = z.string().trim().min(1, "Write a message").max(20_000, "Keep messages under 20,000 characters");

export const newTicketSchema = z.object({
  subject: subjectSchema,
  body: bodySchema,
});

export const agentTicketSchema = newTicketSchema.extend({
  requesterId: z.string().min(1, "Choose the customer"),
  priority: prioritySchema,
});

export const tagNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Use at least 2 characters")
  .max(32)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, numbers and hyphens");

export const slaPolicySchema = z
  .object({
    priority: prioritySchema,
    firstResponseMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(60 * 24 * 30),
    resolutionMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(60 * 24 * 90),
  })
  .refine((v) => v.resolutionMinutes >= v.firstResponseMinutes, {
    message: "Resolution can't be faster than first response",
    path: ["resolutionMinutes"],
  });

export const inviteSchema = z.object({ email: emailSchema, role: staffRoleSchema });

export const savedViewSchema = z.object({
  name: z.string().trim().min(2, "Name the view").max(40),
  query: z.string().max(500),
});

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
