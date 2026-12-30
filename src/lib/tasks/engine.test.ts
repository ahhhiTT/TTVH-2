// Automated checks of the task rules confirmed by the Director (run: npm test).
// They guard the Point system, SLA, scheduling and the 30/12/2026 rules against regressions.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SETTINGS, DEFAULT_TEMPLATES, dueOf, END_OF_DAY } from "./catalog";
import { buildDay, calCounts, calKey, DEFAULT_CAL_RULES, levelFromMinutes, occurs, points, stdKey, summarize } from "./engine";
import { addDays, isDoubleDay, isWorkday, nextWorkday, setHolidays } from "./time";
import type { CalEvent, PersonState, Template } from "./types";

const S = DEFAULT_SETTINGS;
const store = { id: "s1", label: "Brand · TikTok", short: "Brand", h: 1 };
const base = (over: Partial<PersonState> = {}): PersonState => ({ personId: "p1", stores: [store], marks: [], adhoc: [], days: [], moves: [], ...over });
const build = (day: string, state: PersonState, now = 600, today = day, templates: Template[] = DEFAULT_TEMPLATES) => buildDay({ day, today, now, settings: S, templates, state });

describe("Point (Director 16/12/2026)", () => {
  it("levels are 0,5 / 1 / 2 / 4 / 6 / 8 Point", () => {
    assert.deepEqual(
      ["C1", "C2", "C3", "C4", "C5", "C6"].map((l) => points(S, l as "C1", 0)),
      [0.5, 1, 2, 4, 6, 8],
    );
  });
  it("Meeting / Learning = minutes / 15", () => {
    assert.equal(points(S, "LARK", 60), 4);
    assert.equal(points(S, "LARK", 50), 3.3);
  });
  it("factor H multiplies the level Point", () => assert.equal(points(S, "C4", 0, 1.5), 6));
  it("target 32, warning 40", () => {
    assert.equal(S.target, 32);
    assert.equal(S.warn, 40);
  });
  it("suggested level from planned minutes", () => {
    assert.deepEqual([15, 30, 45, 90, 120].map(levelFromMinutes), ["C2", "C3", "C4", "C5", "C6"]);
  });
});

describe("SLA deadline (dueOf)", () => {
  it("end rounded up to the next full hour", () => {
    assert.equal(dueOf(9 * 60 + 5, 9 * 60), 10 * 60);
    assert.equal(dueOf(10 * 60, 9 * 60 + 30), 10 * 60);
  });
  it("tasks outside working hours are due 24:00", () => {
    assert.equal(dueOf(7 * 60 + 50, 7 * 60 + 30), END_OF_DAY); // starts before 8:00
    assert.equal(dueOf(17 * 60 + 45, 17 * 60 + 20), END_OF_DAY); // ends after 17:30
  });
});

describe("calendar", () => {
  it("weekends are not working days", () => {
    assert.equal(isWorkday("2027-01-02"), false); // Saturday
    assert.equal(isWorkday("2026-12-30"), true);
    assert.equal(nextWorkday("2027-01-01"), "2027-01-04");
  });
  it("double days", () => {
    assert.equal(isDoubleDay("2026-12-12"), true);
    assert.equal(isDoubleDay("2026-12-13"), false);
  });
  it("addDays crosses months and years", () => assert.equal(addDays("2026-12-31", 1), "2027-01-01"));
  it("a day off wins over a double-day sale, and its tasks move to the working day before", () => {
    setHolidays(["2027-01-01"]);
    try {
      assert.equal(isWorkday("2027-01-01"), false);
      assert.equal(nextWorkday("2026-12-31"), "2027-01-04");
      assert.equal(occurs("Thứ 6", "2027-01-01"), false);
      assert.equal(occurs("Ngày 1", "2026-12-31"), true);
    } finally {
      setHolidays([]);
    }
  });
});

describe("occurs (frequency rules)", () => {
  it("daily tasks only on working days", () => {
    assert.equal(occurs("Hằng ngày", "2026-12-30"), true);
    assert.equal(occurs("Hằng ngày", "2027-01-02"), false);
  });
  it("Friday tasks", () => {
    assert.equal(occurs("Thứ 6", "2027-01-01"), true);
    assert.equal(occurs("Thứ 6", "2026-12-31"), false);
  });
  it("a date on a weekend moves to the working day before", () => {
    // 2027-01-10 is a Sunday -> Friday 2027-01-08
    assert.equal(occurs("Ngày 10", "2027-01-08"), true);
    assert.equal(occurs("Ngày 10", "2027-01-11"), false);
  });
  it("D+1 follow-ups move to the working day after", () => {
    // 2026-12-12 (double day) is a Saturday: D+1 = Sunday 13 -> Monday 14
    assert.equal(occurs("D+1", "2026-12-14"), true);
    assert.equal(occurs("D+1", "2026-12-11"), false);
  });
});

describe("buildDay", () => {
  const day = "2026-12-30";
  it("standard tasks never overlap and sit in working hours when they fit", () => {
    const list = build(day, base()).filter((t) => t.src === "std");
    assert.ok(list.length > 0);
    const sorted = [...list].sort((a, b) => a.start! - b.start!);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].start! >= sorted[i - 1].end!, `${sorted[i].name} overlaps`);
  });
  it("a late open task is marked late, a done task is not", () => {
    const list = build(day, base(), 23 * 60);
    const first = list.find((t) => t.src === "std" && t.due !== END_OF_DAY)!;
    assert.equal(first.late, true);
    const done = build(day, base({ marks: [{ personId: "p1", key: first.key, day, status: "done", doneAt: null, lateReason: null, lateLabel: null }] }), 23 * 60);
    assert.equal(done.find((t) => t.key === first.key)!.late, false);
  });
  it("Không áp dụng: out of the plan, no Point, never late (30/12/2026)", () => {
    const all = build(day, base(), 23 * 60);
    const x = all.find((t) => t.src === "std")!;
    const na = build(day, base({ marks: [{ personId: "p1", key: x.key, day, status: "na", doneAt: null, lateReason: null, lateLabel: null, naReason: "Store nghỉ" }] }), 23 * 60);
    const item = na.find((t) => t.key === x.key)!;
    assert.equal(item.late, false);
    assert.equal(summarize(na).n, summarize(all).n - 1);
    assert.equal(summarize(na).plan, Math.round((summarize(all).plan - x.pts) * 10) / 10);
  });
  it("a task handed to Growth Support leaves the PIC's day and joins the Support's", () => {
    const tpl = DEFAULT_TEMPLATES.find((t) => t.freq === "Hằng ngày")!;
    const del = { id: 1, storeId: store.id, templateId: tpl.id, fromPerson: "p1", toPerson: "p2", validFrom: day, validTo: null, note: null };
    const pic = build(day, base({ delegations: [del] }));
    assert.equal(pic.some((t) => t.key === stdKey(day, store.id, tpl.id)), false);
    const sup = build(day, { personId: "p2", stores: [], supportStores: [store], delegations: [del], marks: [], adhoc: [], days: [], moves: [] });
    const got = sup.find((t) => t.key === stdKey(day, store.id, tpl.id));
    assert.equal(got?.delegatedFrom, "p1");
  });
});

describe("Lark Calendar meetings", () => {
  const day = "2026-12-30";
  const ev = (id: string, start: number | null, end: number | null, rsvp: CalEvent["rsvp"], organizer = false, allDay = false): CalEvent => ({ personId: "p1", id: `${id}@${day}`, day, start, end, allDay, title: id, rsvp, organizer });
  it("default rules (TBD): accepted, organiser and maybe count; no reply, declined, all-day, outside hours do not", () => {
    const r = DEFAULT_CAL_RULES;
    assert.equal(calCounts(ev("a", 600, 660, "accept"), r), true);
    assert.equal(calCounts(ev("o", 600, 660, null, true), r), true);
    assert.equal(calCounts(ev("m", 600, 660, "tentative"), r), true);
    assert.equal(calCounts(ev("n", 600, 660, "needs_action"), r), false);
    assert.equal(calCounts(ev("d", 600, 660, "decline", true), r), false);
    assert.equal(calCounts(ev("ad", null, null, "accept", false, true), r), false);
    assert.equal(calCounts(ev("late", 1080, 1140, "accept"), r), false);
  });
  it("declined never counts, whatever the rules", () => {
    assert.equal(calCounts(ev("d", 600, 660, "decline"), { accepted: true, tentative: true, noReply: true, allDay: true, outside: true }), false);
  });
  it("a meeting becomes a Meeting task at its own time and standard tasks avoid it", () => {
    const list = build(day, base({ calendar: [ev("hop", 600, 660, "accept")] }));
    const m = list.find((t) => t.key === calKey(`hop@${day}`))!;
    assert.equal(m.pts, 4);
    assert.equal(m.start, 600);
    assert.equal(list.filter((t) => t.src === "std" && t.start! < 660 && t.end! > 600).length, 0);
  });
});
