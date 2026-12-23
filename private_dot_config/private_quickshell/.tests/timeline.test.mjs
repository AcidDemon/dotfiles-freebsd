import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_notifications/private_styles/private_timeline/private_River.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const R = new Function(src + "; return { past, future, gapLabel, gapHeight, dayLabel, timeLabel };")();

const now = new Date(2026, 11, 6, 15, 6).getTime();
const ago = minutes => now - minutes * 60000;
const entry = (key, level, ...ids) => ({ key, level, items: ids.map(id => ({ id })) });
const show = rows => rows.map(row => row.kind === "gap" ? row.label : row.key);

// arrival rules, urgency does not; critical is pinned next to now
const arrivals = { 1: ago(1), 2: ago(8), 3: ago(33), 4: ago(35), 5: ago(107), 6: ago(20) };
const list = [entry("tea", "critical", 2), entry("download", "normal", 1), entry("mara", "normal", 3, 4), entry("invoice", "normal", 5), entry("updates", "low", 6)];
assert.deepEqual(show(R.past(list, arrivals, now)), ["tea", "download", "12 min", "updates", "13 min", "mara", "1 h 12", "invoice"]);

// an old critical one never stretches or hides the gap below it
assert.deepEqual(show(R.past([entry("old", "critical", 5), entry("mara", "normal", 3)], arrivals, now)), ["old", "33 min", "mara"]);
// a message between two of another sender's breaks their stretch, not the axis
assert.deepEqual(show(R.past([entry("a", "normal", 1, 5), entry("b", "normal", 2)], arrivals, now)), ["a", "7 min", "b"]);
// the clock ticks only twice a minute, so a message can be newer than now; a missing arrival counts as now
assert.deepEqual(show(R.past([entry("a", "normal", 1), entry("b", "normal", 9)], { 1: now + 20000 }, now)), ["a", "b"]);
assert.deepEqual(R.past([], {}, now), []);
assert.equal(new Set(R.past(list, arrivals, now).map(row => row.key)).size, 8);

const todo = (id, due, done = false) => ({ id, due, done, text: "" });
const todos = [todo(1, "2026-12-06"), todo(2, "2026-12-09"), todo(3, ""), todo(4, "", true), todo(5, "2026-12-01"), todo(6, "2026-12-10")];
assert.deepEqual(show(R.future(todos, "2026-12-06", () => false)), ["todo:3", "todo:6", "todo:2", "3 days", "todo:1", "todo:5"]);
assert.deepEqual(show(R.future(todos, "2026-12-06", t => t.id === 4)), ["todo:4", "todo:3", "todo:6", "todo:2", "3 days", "todo:1", "todo:5"]);
assert.deepEqual(R.future(todos, "2026-12-06", () => false).filter(row => row.overdue).map(row => row.key), ["todo:5"]);
// nothing due today: the gap still starts at today
assert.deepEqual(show(R.future([todo(2, "2027-01-05")], "2026-12-06", () => false)), ["todo:2", "30 days"]);

assert.deepEqual([5, 60, 72, 1440, 3 * 1440].map(m => R.gapLabel(m * 60000)), ["5 min", "1 h", "1 h 12", "1 day", "3 days"]);
assert.ok(R.gapHeight(5 * 60000) === 24 && R.gapHeight(25 * 60000) < R.gapHeight(72 * 60000) && R.gapHeight(1e12) === 38);

const weekdays = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
assert.deepEqual(["", "2026-12-06", "2026-12-09", "2026-12-24", "2026-12-01", "2027-01-02"].map(iso => R.dayLabel(iso, "2026-12-06", weekdays)),
    ["anytime", "today", "Mi 9", "24.12", "01.12", "02.01.27"]);
assert.deepEqual([ago(3), ago(16 * 60), ago(9 * 1440)].map(ms => R.timeLabel(ms, now, weekdays)), ["15:03", "Sa 23:06", "27.11"]);

console.log("timeline ok");
