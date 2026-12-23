import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_notifications/private_styles/private_island/private_Liquid.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const L = new Function(src + "; return { ease, path, skyline, hub, hang, chain };")();

const points = path => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
const box = path => {
    const all = points(path);
    const x = all.map(p => p[0]), y = all.map(p => p[1]);
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};

// it lands on the end and never passes it
assert.equal(L.ease(0, 50, 100), 0);
assert.equal(L.ease(200, 50, 100), 1);
for (let t = 0; t <= 100; t++) assert.ok(L.ease(t, 0, 100) <= 1);

// at rest the hub and the chain are the bar's pill
const pill = L.hub(500, 200, 10, 60, [100, 300, 700, 900], [48, 48, 48]);
assert.deepEqual(box(pill), [400, 10, 600, 48]);
assert.equal(L.chain(500, 200, 10, 48, 60, 90, []), pill);

// open, it reaches every edge, and its path stays short enough to rebuild per frame
const open = L.hub(500, 200, 10, 60, [100, 300, 700, 900], [400, 700, 500]);
assert.deepEqual(box(open), [100, 10, 900, 700]);
assert.ok(points(open).length <= 12 * 5);

// near-equal neighbours become one edge
assert.deepEqual(L.skyline([500, 530, 700], 60), [530, 530, 700]);
assert.deepEqual(L.skyline([500, 800, 600], 60), [500, 800, 600]);

// a drop that is gone leaves the others exactly where they are without it
const full = { grow: 1, width: 640, height: 100 };
const gone = { grow: 0, width: 600, height: 80 };
const without = L.hang([full, full], 200, 60, 90, 26);
for (const list of [[gone, full, full], [full, gone, full], [full, full, gone]]) {
    assert.deepEqual(L.hang(list, 200, 60, 90, 26).filter(d => d.height > 0), without);
}
assert.equal(without[1].y, 60 + 100 + 26);

// half-grown shapes are still numbers
for (let grow = 0; grow <= 1; grow += 0.05) {
    const placed = L.hang([{ ...full, grow }, full, { ...gone, grow: 1 - grow }], 200, 60, 90, 26);
    assert.ok(!/NaN|Infinity/.test(L.chain(400, 372, 10, 48, 60, 90, placed)));
    assert.ok(!/NaN|Infinity/.test(L.hub(500, 200, 10, 60, [100, 300, 700, 900], [48 + 300 * grow, 48 + 600 * grow, 48 + 400 * grow])));
}
