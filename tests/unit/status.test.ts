import { describe, expect, it } from "vitest";
import { allowedTransitions, canTransition } from "@/lib/status";
import type { TicketStatus } from "@/generated/prisma/enums";

const ALL: TicketStatus[] = ["OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"];

describe("ticket lifecycle", () => {
  it("lets staff move between the working states and solve from any of them", () => {
    for (const from of ["OPEN", "PENDING", "ON_HOLD"] as const) {
      expect(canTransition(from, "SOLVED", "AGENT")).toBe(true);
      expect(canTransition(from, "CLOSED", "AGENT")).toBe(false);
    }
    expect(canTransition("OPEN", "PENDING", "AGENT")).toBe(true);
    expect(canTransition("PENDING", "ON_HOLD", "ADMIN")).toBe(true);
  });

  it("only closes solved tickets, and nothing leaves CLOSED", () => {
    expect(canTransition("SOLVED", "CLOSED", "AGENT")).toBe(true);
    for (const to of ALL) {
      expect(canTransition("CLOSED", to, "ADMIN")).toBe(false);
      expect(canTransition("CLOSED", to, "CUSTOMER")).toBe(false);
    }
  });

  it("never allows a no-op transition", () => {
    for (const s of ALL) expect(canTransition(s, s, "ADMIN")).toBe(false);
  });

  it("limits customers to solving their ticket or reopening a solved one", () => {
    expect(allowedTransitions("OPEN", "CUSTOMER")).toEqual(["SOLVED"]);
    expect(allowedTransitions("SOLVED", "CUSTOMER")).toEqual(["OPEN"]);
    expect(canTransition("OPEN", "PENDING", "CUSTOMER")).toBe(false);
    expect(canTransition("SOLVED", "CLOSED", "CUSTOMER")).toBe(false);
  });
});
