import { describe, expect, it, vi } from "vitest";
import { getMiDiaStartOfDay, getMiDiaToday } from "@/features/home/miDiaSettings";
import { getLimits, type UsageSnapshot } from "@/features/billing/limits";
import { computeLimitAlerts } from "@/features/billing/limitAlerts";
import { localDateStr } from "@/lib/utils";
import type { Workspace } from "@/types";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const schedule = {
  myDayTimezone: "America/Mexico_City",
  myDayResetTime: "03:00",
  myDayStartTime: "07:00",
} as Workspace;

describe("Mi día workspace schedule", () => {
  it("keeps yesterday's tasks until 03:00 in the workspace timezone", () => {
    expect(getMiDiaToday(schedule, new Date("2027-01-02T08:59:59Z"))).toBe("2027-01-01");
    expect(getMiDiaToday(schedule, new Date("2027-01-02T09:00:00Z"))).toBe("2027-01-02");
  });

  it("switches the suggestions date at 07:00 independently of reset", () => {
    const previous = getMiDiaStartOfDay(schedule, new Date("2027-01-02T12:59:59Z"));
    const next = getMiDiaStartOfDay(schedule, new Date("2027-01-02T13:00:00Z"));
    expect(localDateStr(previous)).toBe("2027-01-01");
    expect(localDateStr(next)).toBe("2027-01-02");
  });
});

describe("usage alerts", () => {
  const usage: UsageSnapshot = {
    members: 1, activeTasks: 40, projects: 0, assignees: 0, blockedDays: 0,
    meetingsThisMonth: 0, eventsThisMonth: 0, workspaces: 1,
  };

  it("skips disabled resources and reports the 80% and 100% thresholds", () => {
    const limits = getLimits("free", "personal");
    expect(computeLimitAlerts(limits, usage, "free")).toContainEqual(
      expect.objectContaining({ resource: "active_tasks", kind: "near" }),
    );
    const alerts = computeLimitAlerts(limits, { ...usage, activeTasks: 50 }, "free");
    expect(alerts).toContainEqual(expect.objectContaining({ resource: "active_tasks", kind: "at" }));
    expect(alerts.some((alert) => alert.resource === "assignees")).toBe(false);
  });
});
