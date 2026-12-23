import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_styles/private_Reels.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const R = new Function(src + "; return { families, extras, ring, label, matches, baseOf, otherFamily, wildMix, direction, travel };")();
const look = i => R.families[i].styles;

assert.equal(R.label(2, "dayboard"), "Launchpad");
assert.equal(R.label(2, "timeline"), "Timeline");
assert.equal(R.label(0, "slash"), "Slash");
assert.equal(R.label(3, "chamfer"), "Chamfer");
assert.equal(R.label(3, "tag"), "Hanging tag");
assert.equal(R.ring(0).length, 7);
assert.deepEqual(R.ring(0).slice(5), ["chamfer", "slash"]);
assert.deepEqual(R.ring(2).slice(6), ["island", "timeline", "bento"]);
assert.deepEqual(R.ring(3).slice(5), ["chamfer", "tag"]);

const mixed = ["orrery", "capsule", "timeline", "orrery", "orrery"];
assert.equal(R.matches(mixed, 3), 3);
assert.equal(R.baseOf(mixed), 3);
// two against two: the bar decides
assert.equal(R.baseOf(["sidecar", "capsule", "island", "capsule", "sidecar"]), 4);
assert.equal(R.baseOf(["capsule", "sidecar", "island", "capsule", "sidecar"]), 1);

// a spin reaches every family but the one shown
for (let base = 0; base < R.families.length; base++) {
    const seen = new Set();
    for (let r = 0; r < 1; r += 0.01) seen.add(R.otherFamily(base, () => r));
    assert.equal(seen.size, R.families.length - 1);
    assert.ok(!seen.has(base));
}

// a wild mix only lands on styles that exist
const built = [look(1).slice(0, 1), ["drawer", "orrery"], ["island", "classic"], ["classic"], ["classic"]];
for (let r = 0; r < 1; r += 0.01) R.wildMix(built, () => r).forEach((style, part) => assert.ok(built[part].includes(style)));

const five = R.ring(0);
assert.equal(R.direction(five, "classic", "sidecar"), -1);
assert.equal(R.direction(five, "classic", "launchpad"), 1);

// a turn never goes back or past the end and stops softly
for (const rise of [0.02, 0.14, 0.22]) {
    for (let t = 0; t < 1; t += 0.001) {
        assert.ok(R.travel(t + 0.001, rise) >= R.travel(t, rise) && R.travel(t, rise) <= 1);
    }
    assert.ok(R.travel(1, rise) === 1 && 1 - R.travel(0.999, rise) < 1e-6);
}
