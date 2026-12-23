// buckets stay put when a sample arrives, stacked curves never cross or overshoot,
// the crosshair's dot sits on the drawn curve
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const src = readFileSync(new URL("../private_desktop/private_bar/private_charts/private_HistoryMath.js", import.meta.url), "utf8").replace(".pragma library", "");
const M = new Function(`${src}; return { buckets, bytes, smooth, onCurve, runs, ago, span, steps, duration, relative };`)();

// y of a `smooth` path at each point's x: the quadratic from the midpoint before to the midpoint after, at t = 0.5
function curveAt(ys, i) {
    const pts = ys.map((y, k) => [k * 3, y]);
    const q = M.smooth(pts, false).match(/Q[^QL]+/g) ?? [];
    if (i === 0 || i === ys.length - 1) return ys[i];
    const [cx, cy, ex, ey] = q[i - 1].slice(1).trim().split(/\s+/).map(Number);
    const sy = (ys[i - 1] + ys[i]) / 2;
    return 0.25 * sy + 0.5 * cy + 0.25 * ey;
}

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let run = 0; run < 200; run++) {
    const n = 3 + Math.floor(rnd() * 60);
    // three parts with spikes and zeros, stacked
    const parts = [0, 1, 2].map(() => Array.from({ length: n }, () => rnd() < 0.2 ? 0 : rnd() * 40));
    const sums = parts.map((_, p) => parts[0].map((_, i) => parts.slice(0, p + 1).reduce((s, q) => s + q[i], 0)));
    for (let i = 0; i < n; i++) {
        for (let p = 1; p < 3; p++) assert.ok(M.onCurve(sums[p], i) >= M.onCurve(sums[p - 1], i) - 1e-9, "stacked curves cross");
        assert.ok(Math.abs(M.onCurve(sums[2], i) - curveAt(sums[2], i)) < 0.02, "dot is off the curve");
        const near = sums[2].slice(Math.max(0, i - 1), i + 2);
        const y = M.onCurve(sums[2], i);
        assert.ok(y >= Math.min(...near) - 1e-9 && y <= Math.max(...near) + 1e-9, "curve overshoots");
    }
}

// a new sample changes only the newest bucket
const col = Array.from({ length: 400 }, (_, i) => Math.sin(i) * 50 + 50);
const a = M.buckets({ v: col, w: col }, 1_000_000_000, 3000, 1_000_000_000 - 900000, 7);
const b = M.buckets({ v: [...col.slice(1), 42], w: [...col.slice(1), 42] }, 1_000_003_000, 3000, 1_000_003_000 - 900000, 7);
for (const p of a.slice(1, -1)) {
    const q = b.find(r => r.t === p.t);
    assert.ok(q, `bucket at ${p.t} moved`);
    assert.equal(q.v.v, p.v.v);
    assert.equal(q.v.w, p.v.w);
}

assert.deepEqual(M.runs([80, 90, 91, 70, 95, 60], 88), [{ from: 1, to: 2 }, { from: 4, to: 4 }]);
assert.equal(M.ago(-2855000, true), "−47m35s");
assert.equal(M.ago(-2855000, false), "−47m");
assert.equal(M.ago(4800000, false), "+1h20m");
assert.equal(M.span(385000), "6 min 25 s");

assert.deepEqual(M.steps(62.5), [0, 16, 32, 48, 62.5]);
assert.equal(M.duration(4 * 3600000 + 50 * 60000), "4:50");
assert.equal(M.relative(-900000), "−15m");
assert.equal(M.relative(0), "now");

assert.deepEqual([0, 512, 999.6, 4210, 9960, 84000, 1.3e9, 5e15].map(M.bytes), ["0 B", "512 B", "1.0 kB", "4.2 kB", "10 kB", "84 kB", "1.3 GB", "5000 TB"]);
