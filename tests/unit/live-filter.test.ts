import { describe, expect, it } from "vitest";
import { canReceive, forWire, type LiveEvent } from "@/lib/live-filter";

const ws = "w1";
const agent = { workspaceId: ws, userId: "agent", role: "AGENT" as const };
const owner = { workspaceId: ws, userId: "cust", role: "CUSTOMER" as const };
const other = { workspaceId: ws, userId: "cust2", role: "CUSTOMER" as const };
const outsider = { workspaceId: "w2", userId: "agent2", role: "ADMIN" as const };

const note: LiveEvent = { workspaceId: ws, scope: "internal", kind: "note", ticketId: "t", number: 1 };
const reply: LiveEvent = { workspaceId: ws, scope: "public", kind: "message", ticketId: "t", number: 1, requesterId: "cust" };
const bell: LiveEvent = { workspaceId: ws, scope: "user", kind: "notification", userId: "cust" };

describe("live event filter", () => {
  it("never sends internal events to customers, even the ticket's own requester", () => {
    expect(canReceive(owner, note)).toBe(false);
    expect(canReceive(owner, { ...note, requesterId: "cust" })).toBe(false);
    expect(canReceive(agent, note)).toBe(true);
  });

  it("sends public ticket events only to that ticket's requester among customers", () => {
    expect(canReceive(owner, reply)).toBe(true);
    expect(canReceive(other, reply)).toBe(false);
    expect(canReceive(agent, reply)).toBe(true);
  });

  it("keeps workspaces apart and personal notifications personal", () => {
    expect(canReceive(outsider, reply)).toBe(false);
    expect(canReceive(outsider, note)).toBe(false);
    expect(canReceive(owner, bell)).toBe(true);
    expect(canReceive(agent, bell)).toBe(false);
  });

  it("puts no ids or text on the wire", () => {
    expect(forWire(reply)).toEqual({ kind: "message", scope: "public", number: 1 });
  });
});
