import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { seal, splitEvent, unseal } from "./lark-calendar";

const ts = (s: string) => String(Date.parse(s) / 1000);

describe("Lark Calendar helpers", () => {
  it("events are placed in Vietnam time", () => {
    const [e] = splitEvent("p", { event_id: "a", summary: "Họp", start_time: { timestamp: ts("2026-12-30T10:00:00+07:00") }, end_time: { timestamp: ts("2026-12-30T11:30:00+07:00") } }, "accept", false);
    assert.deepEqual([e.day, e.start, e.end, e.id], ["2026-12-30", 600, 690, "a@2026-12-30"]);
  });
  it("an event past midnight is split per day", () => {
    const parts = splitEvent("p", { event_id: "b", start_time: { timestamp: ts("2026-12-30T23:00:00+07:00") }, end_time: { timestamp: ts("2026-12-31T01:00:00+07:00") } }, null, true);
    assert.deepEqual(parts.map((x) => [x.day, x.start, x.end]), [["2026-12-30", 1380, 1440], ["2026-12-31", 0, 60]]);
  });
  it("all-day end date is exclusive", () => {
    const parts = splitEvent("p", { event_id: "c", start_time: { date: "2026-12-30" }, end_time: { date: "2027-01-01" } }, "accept", false);
    assert.deepEqual(parts.map((x) => x.day), ["2026-12-30", "2026-12-31"]);
  });
  it("tokens round-trip through encryption and a tampered value is rejected", () => {
    const s = seal("u-secret-token");
    assert.notEqual(s, "u-secret-token");
    assert.equal(unseal(s), "u-secret-token");
    assert.equal(unseal(s.slice(0, -2) + "xx"), null);
  });
});
