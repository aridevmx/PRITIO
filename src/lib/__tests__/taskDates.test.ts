import { describe, expect, it } from "vitest";
import { moveTaskToDay } from "@/features/tasks/dates";
import type { Task } from "@/types";

describe("moveTaskToDay", () => {
  it("programa una tarea capturada sin fecha", () => {
    expect(moveTaskToDay({} as Task, "2026-12-30")).toEqual({ dueDate: "2026-12-30" });
  });

  it("conserva el rango de un evento de varios días al cambiarlo de semana", () => {
    const event = {
      kind: "event",
      dueDate: "2026-12-30",
      startDate: "2026-12-30",
      endDate: "2027-01-01",
    } as Task;
    expect(moveTaskToDay(event, "2027-01-04")).toMatchObject({
      dueDate: "2027-01-04",
      startDate: "2027-01-04",
      endDate: "2027-01-06",
    });
  });

  it("conserva la hora local de una junta que termina al día siguiente", () => {
    const meeting = {
      kind: "meeting",
      dueDate: "2026-12-30",
      startAt: new Date(2026, 11, 30, 23, 45).toISOString(),
      endAt: new Date(2026, 11, 31, 0, 15).toISOString(),
    } as Task;
    expect(moveTaskToDay(meeting, "2027-01-04")).toMatchObject({
      dueDate: "2027-01-04",
      startAt: new Date(2027, 0, 4, 23, 45).toISOString(),
      endAt: new Date(2027, 0, 5, 0, 15).toISOString(),
    });
  });
});
