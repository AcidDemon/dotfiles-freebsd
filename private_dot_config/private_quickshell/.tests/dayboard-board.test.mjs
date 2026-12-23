import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_notifications/private_styles/private_dayboard/private_Board.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const B = new Function(src + "; return { sections, arrange };")();

// entries come critical first and low last; an app's conversations share a section, the quiet ones share theirs
const entry = (app, level) => ({ app, level });
const found = B.sections([entry("Timer", "critical"), entry("Signal", "normal"), entry("Mail", "normal"), entry("Signal", "normal"), entry("System", "low"), entry("Mail", "low")]);
assert.deepEqual(found.map(s => [s.key, s.entries.length]), [["app Timer", 1], ["app Signal", 2], ["app Mail", 1], ["low", 2]]);
assert.deepEqual(B.sections([]), []);

const size = (key, h) => ({ key, h });
const cols = layout => Object.fromEntries(Object.entries(layout.places).map(([key, at]) => [key, at.x / 110]));
const all = [size("a", 200), size("b", 300), size("c", 100), size("d", 50), size("e", 50)];
const first = B.arrange(all, 3, 100, 10, {});
assert.deepEqual(cols(first), { a: 0, b: 1, c: 2, d: 2, e: 2 });
assert.equal(first.places.e.y, 170);
assert.equal(first.height, 300);

// what stays does not change column, what is new takes the shortest
const fewer = B.arrange(all.filter(s => s.key !== "c").concat(size("f", 10)), 3, 100, 10, first.homes);
assert.deepEqual(cols(fewer), { a: 0, b: 1, d: 2, e: 2, f: 2 });
assert.equal(fewer.places.d.y, 0);

// an empty column deals them again
assert.deepEqual(cols(B.arrange(all.slice(1), 3, 100, 10, first.homes)), { b: 0, c: 1, d: 2, e: 2 });
assert.equal(B.arrange([], 1, 100, 10, {}).height, 0);
