import { describe, expect, it } from "vitest";
import { can, isStaff } from "@/lib/permissions";

describe("role permissions", () => {
  it("gives admins everything and agents only ticket work and analytics", () => {
    expect(can("ADMIN", "team.manage")).toBe(true);
    expect(can("AGENT", "tickets.work")).toBe(true);
    expect(can("AGENT", "analytics.view")).toBe(true);
    expect(can("AGENT", "team.manage")).toBe(false);
    expect(can("AGENT", "performance.view")).toBe(false);
    expect(can("AGENT", "workspace.manage")).toBe(false);
  });

  it("gives customers no console permissions at all", () => {
    for (const p of ["workspace.manage", "team.manage", "tickets.work", "analytics.view", "performance.view", "email.log"] as const) {
      expect(can("CUSTOMER", p)).toBe(false);
    }
    expect(isStaff("CUSTOMER")).toBe(false);
  });
});
