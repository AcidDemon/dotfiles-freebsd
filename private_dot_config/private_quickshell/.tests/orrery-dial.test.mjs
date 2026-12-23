import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_notifications/private_styles/private_orrery/private_Dial.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const D = new Function(src + "; return { slotY, turnY, fit, valueAt, tab };")();

const heights = [58, 58, 58, 38], card = 244;

// the focused row sits in the reticle, its neighbours clear the card, low rows are packed tighter
assert.equal(D.slotY(1, 1, heights, card), 0);
assert.equal(D.slotY(2, 1, heights, card), 122 + 16 + 29);
assert.equal(D.slotY(0, 1, heights, card), -(122 + 16 + 29));
assert.equal(D.slotY(3, 1, heights, card), 122 + 16 + 58 + 10 + 19);

// a turning ring runs from slot to slot without a jump, also past the ends of the list
assert.equal(D.turnY(2, 1, heights, card), D.slotY(2, 1, heights, card));
assert.equal(D.turnY(2, 1.5, heights, card), D.slotY(2, 1, heights, card) / 2);
assert.ok(Math.abs(D.turnY(2, 1.9999, heights, card)) < 0.1);
assert.ok(Number.isFinite(D.turnY(0, -2.2, heights, card)) && Number.isFinite(D.turnY(3, 5.5, heights, card)));

// rows that fit, where the last one ends, and how many are left over
assert.deepEqual(D.fit(1, 1, heights, card, 1000), { count: 2, end: 122 + 16 + 58 + 10 + 38, hidden: 0 });
assert.deepEqual(D.fit(1, 1, heights, card, 200), { count: 1, end: 196, hidden: 1 });
assert.deepEqual(D.fit(3, -1, heights, card, 100), { count: 0, end: 122, hidden: 3 });
assert.equal(D.fit(-1, 1, [], card, 500).hidden, 0);

// volume runs up from the horizon, the microphone down; past the ends it clamps
const at = (deg, from, to) => D.valueAt(Math.cos(deg * Math.PI / 180) * 300, Math.sin(deg * Math.PI / 180) * 300, from, to);
assert.ok(Math.abs(at(198, 198, 265)) < 1e-9 && Math.abs(at(265, 198, 265) - 1) < 1e-9);
assert.ok(Math.abs(at(231.5, 198, 265) - 0.5) < 1e-9 && Math.abs(at(128.5, 162, 95) - 0.5) < 1e-9);
assert.equal(at(181, 198, 265), 0);
assert.equal(at(91, 162, 95), 1);
