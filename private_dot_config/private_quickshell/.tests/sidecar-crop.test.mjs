import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../private_desktop/private_launcher/private_styles/private_sidecar/private_crop.js", import.meta.url), "utf8").replace(/^\.pragma library\n/, "");
const C = new Function(src + "; return { niriWindow, windowRect };")();

const workspaces = [
    { id: 1, idx: 1, output: "DP-1", is_active: true },
    { id: 2, idx: 2, output: "DP-1", is_active: false },
    { id: 3, idx: 1, output: "eDP-1", is_active: true }
];
// the shapes niri 26.04 sends: floating windows carry a view position, tiles only their column
const floating = (workspace, pos, size = [1000, 800]) => ({
    id: 7, app_id: "kitty", title: "~/nixfiles", workspace_id: workspace, is_floating: true,
    layout: { pos_in_scrolling_layout: null, tile_pos_in_workspace_view: pos, window_offset_in_tile: [4, 4], window_size: size, tile_size: [size[0] + 8, size[1] + 8] }
});
const tiled = (workspace, column) => ({
    id: 9, app_id: "nvim", title: "init.lua", workspace_id: workspace, is_floating: false,
    layout: { pos_in_scrolling_layout: [column, 1], tile_pos_in_workspace_view: null, window_offset_in_tile: [0, 0], window_size: [1695, 1364], tile_size: [1695, 1364] }
});

// a floating window on the active workspace: its position plus the border offset
assert.deepEqual(C.windowRect(floating(1, [100, 60]), workspaces, "DP-1", 5120, 1440), { x: 104, y: 64, width: 1000, height: 800 });

// inactive workspace, other output, no layout
assert.equal(C.windowRect(floating(2, [100, 60]), workspaces, "DP-1", 5120, 1440), null);
assert.equal(C.windowRect(floating(3, [100, 60]), workspaces, "DP-1", 5120, 1440), null);
assert.equal(C.windowRect({ workspace_id: 1 }, workspaces, "DP-1", 5120, 1440), null);

// tiles have no view position, even on the active workspace
assert.equal(C.windowRect(tiled(1, 1), workspaces, "DP-1", 5120, 1440), null);

// a window hanging off the right edge is clipped to the frame while most of it shows
assert.deepEqual(C.windowRect(floating(1, [4596, 60]), workspaces, "DP-1", 5120, 1440), { x: 4600, y: 64, width: 520, height: 800 });
// and dropped once more than half is off screen
assert.equal(C.windowRect(floating(1, [4700, 60]), workspaces, "DP-1", 5120, 1440), null);
assert.equal(C.windowRect(floating(1, [-2000, 60]), workspaces, "DP-1", 5120, 1440), null);

// toplevels pair with niri windows by app id and title
const windows = [floating(1, [0, 0]), Object.assign(floating(1, [0, 0]), { id: 8, title: "btop" })];
assert.equal(C.niriWindow({ appId: "kitty", title: "btop" }, windows).id, 8);
assert.equal(C.niriWindow({ appId: "foot", title: "btop" }, windows), null);
assert.equal(C.niriWindow(null, windows), null);
