// node private_dot_config/private_quickshell/.tests/parse-check.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const source = fs.readFileSync(path.join(__dirname, "../private_desktop/private_bar/private_Parse.js"), "utf8");
vm.runInThisContext(source.replace(/^\.pragma.*$/m, ""));
const matchSource = fs.readFileSync(path.join(__dirname, "../private_desktop/private_launcher/private_Match.js"), "utf8");
vm.runInThisContext(matchSource.replace(/^\.pragma.*$/m, ""));

const icons = ["a", "b", "c"];
assert.strictEqual(iconFor(0, icons), "a");
assert.strictEqual(iconFor(33, icons), "b");
assert.strictEqual(iconFor(100, icons), "c");

const before = cpuSamples("cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0\ncpu1 50 0 50 400 0\nintr 1 2\nctxt 3");
const after = cpuSamples("cpu  150 0 150 850 50 0 0 0 0 0\ncpu0 100 0 100 400 0\ncpu1 50 0 50 450 50\nintr 1 2\nctxt 3");
assert.deepStrictEqual(cpuUsage(before, after), [
    { name: "cpu", percent: 50, iowait: 25, system: 25, user: 25 },
    { name: "cpu0", percent: 100, iowait: 0, system: 50, user: 50 },
    { name: "cpu1", percent: 0, iowait: 50, system: 0, user: 0 },
]);
assert.deepStrictEqual(cpuUsage(after, after)[0], { name: "cpu", percent: 0, iowait: 0, system: 0, user: 0 });
// nice counts as user; irq, softirq and steal as system; iowait stays out of the busy percent
const parts = cpuUsage(cpuSamples("cpu  0 0 0 0 0 0 0 0"), cpuSamples("cpu  10 10 10 40 10 5 5 10"))[0];
assert.deepStrictEqual(parts, { name: "cpu", percent: 50, iowait: 10, system: 30, user: 20 });
// a per-core iowait counter that stepped back reads as none
assert.strictEqual(cpuUsage(cpuSamples("cpu0 0 0 0 0 10"), cpuSamples("cpu0 10 0 0 90 5"))[0].iowait, 0);

const mem = memInfo("MemTotal: 2097152 kB\nMemFree: 1 kB\nMemAvailable: 1048576 kB\nSwapTotal: 1048576 kB\nSwapFree: 524288 kB\n");
assert.deepStrictEqual([mem.totalG, mem.usedG, mem.pct, mem.swapUsedG, mem.swapPct, mem.swapTotalG], [2, 1, 50, 0.5, 50, 1]);
assert.strictEqual(memInfo("").usedG, 0);
const withArc = memInfo("MemTotal: 2097152 kB\nMemFree: 262144 kB\nMemAvailable: 524288 kB\n", "name type data\nc_min 4 1\nsize 4 536870912\n");
assert.deepStrictEqual([withArc.usedG, withArc.arcG, withArc.cacheG, withArc.freeG, withArc.availG], [1, 0.5, 0.25, 0.25, 1]);
assert.strictEqual(withArc.usedG + withArc.arcG + withArc.cacheG + withArc.freeG, withArc.totalG);
assert.strictEqual(memInfo("MemFree: 2 kB\nMemAvailable: 1 kB\n").cacheG, 0);

const discharging = battery("POWER_SUPPLY_STATUS=Discharging\nPOWER_SUPPLY_CAPACITY=49\nPOWER_SUPPLY_ENERGY_NOW=30000000\nPOWER_SUPPLY_ENERGY_FULL=60000000\nPOWER_SUPPLY_POWER_NOW=20000000\n");
// freebsd: no full-at = 95 scaling, see battery()
assert.deepStrictEqual(discharging, { status: "Discharging", capacity: 49, timeTo: "Empty in 1 h 30 min", watts: 20, energyNow: 30, energyFull: 60 });
const charging = battery("POWER_SUPPLY_STATUS=Charging\nPOWER_SUPPLY_CAPACITY=50\nPOWER_SUPPLY_CHARGE_NOW=1000\nPOWER_SUPPLY_CHARGE_FULL=2000\nPOWER_SUPPLY_CURRENT_NOW=2000\n");
assert.strictEqual(charging.timeTo, "Full in 0 h 30 min");
// charge in µAh at the design voltage, power from current and voltage now
const byCharge = battery("POWER_SUPPLY_STATUS=Discharging\nPOWER_SUPPLY_CHARGE_NOW=2000000\nPOWER_SUPPLY_CHARGE_FULL=4000000\nPOWER_SUPPLY_CURRENT_NOW=-1000000\nPOWER_SUPPLY_VOLTAGE_NOW=12000000\nPOWER_SUPPLY_VOLTAGE_MIN_DESIGN=11000000\n");
assert.deepStrictEqual([byCharge.watts, byCharge.energyNow, byCharge.energyFull], [12, 22, 44]);
assert.strictEqual(battery("POWER_SUPPLY_STATUS=Full\nPOWER_SUPPLY_CAPACITY=99\n").capacity, 99);
assert.strictEqual(battery(""), null);
const atLimit = battery("POWER_SUPPLY_STATUS=Not charging\nPOWER_SUPPLY_POWER_NOW=0\nPOWER_SUPPLY_ENERGY_NOW=33080000\nPOWER_SUPPLY_ENERGY_FULL=67200000\nPOWER_SUPPLY_CAPACITY=49\n");
assert.deepStrictEqual(atLimit, { status: "Not charging", capacity: 49, timeTo: "Plugged", watts: 0, energyNow: 33.08, energyFull: 67.2 });

assert.deepStrictEqual(backlight("intel_backlight,backlight,30720,41%,75000\n"), { device: "intel_backlight", percent: 41 });
assert.strictEqual(backlight(""), null);
const counters = netDev("Inter-|   Receive |  Transmit\n face |bytes    packets errs drop fifo frame compressed multicast|bytes\n    lo: 100 1 0 0 0 0 0 0 100 1 0 0 0 0 0 0\n  eth1:3000 9 0 0 0 0 0 0 600 4 0 0 0 0 0 0\n");
assert.deepStrictEqual(counters, { lo: { rx: 100, tx: 100 }, eth1: { rx: 3000, tx: 600 } });
assert.deepStrictEqual(netRates({ eth1: { rx: 0, tx: 900 } }, counters, 3), { lo: { down: 0, up: 0 }, eth1: { down: 1000, up: 0 } });
assert.deepStrictEqual(netRates({}, counters, 0).eth1, { down: 0, up: 0 });

const nm = nmDevices([
    "GENERAL.DEVICE:eth1", "GENERAL.TYPE:ethernet", "GENERAL.CONNECTION:Wired connection 3", "CAPABILITIES.SPEED:1000 Mb/s",
    "IP4.ADDRESS[1]:192.0.2.2/30", "IP4.GATEWAY:192.0.2.1", "IP4.ROUTE[1]:dst = 192.0.2.0/30, nh = 0.0.0.0, mt = 100",
    "IP4.ROUTE[2]:dst = 0.0.0.0/0, nh = 192.0.2.1, mt = 100", "IP4.DNS[1]:198.51.100.53",
    "IP6.ADDRESS[1]:2001:db8::2/64", "IP6.ADDRESS[2]:fe80::1/64", "IP6.GATEWAY:fe80::ff", "IP6.DNS[1]:fe80::53", "",
    "GENERAL.DEVICE:wlan0", "GENERAL.TYPE:wifi", "GENERAL.CONNECTION:home: 5G", "CAPABILITIES.SPEED:1020 Mb/s",
    "IP4.ADDRESS[1]:198.51.100.7/24", "IP4.ROUTE[1]:dst = 0.0.0.0/0, nh = 198.51.100.1, mt = 600", "",
    "GENERAL.DEVICE:vdi-test", "GENERAL.TYPE:wireguard", "GENERAL.CONNECTION:vdi-test", "CAPABILITIES.SPEED:unknown",
    "IP4.ADDRESS[1]:10.7.0.2/32", "IP4.GATEWAY:", "",
    "GENERAL.DEVICE:eth0", "GENERAL.TYPE:ethernet", "GENERAL.CONNECTION:", "",
].join("\n"));
assert.deepStrictEqual(nm.eth1, { type: "ethernet", connection: "Wired connection 3", speed: 1000, v4: ["192.0.2.2/30"], v6: ["2001:db8::2/64"], gateway: "192.0.2.1", gateway6: "fe80::ff", dns: ["198.51.100.53", "fe80::53"], metric: 100 });
assert.deepStrictEqual([nm.wlan0.connection, nm.wlan0.speed, nm.wlan0.metric], ["home: 5G", 1020, 600]);
assert.deepStrictEqual([nm["vdi-test"].speed, nm["vdi-test"].metric, nm["vdi-test"].v4], [0, null, ["10.7.0.2/32"]]);
// the default route's link first; tunnels and links without a connection are no uplinks
assert.deepStrictEqual(uplinks(nm), ["eth1", "wlan0"]);
assert.deepStrictEqual(uplinks(Object.assign({}, nm, { eth1: Object.assign({}, nm.eth1, { metric: 700 }) })), ["wlan0", "eth1"]);
assert.deepStrictEqual(uplinks({}), []);

const aps = wifiLinks(":wlan0:2412 MHz:40:neighbour\n*:wlan0:5220 MHz:88:home:net\n*:wlan1:5975 MHz:61:six\n*:wlan2:2437 MHz:12:old\n");
assert.deepStrictEqual(aps, { wlan0: { ssid: "home:net", signal: 88, band: "5 GHz" }, wlan1: { ssid: "six", signal: 61, band: "6 GHz" }, wlan2: { ssid: "old", signal: 12, band: "2.4 GHz" } });
assert.deepStrictEqual(wifiLinks(""), {});

assert.strictEqual(publicIp("203.0.113.7\n"), "203.0.113.7");
assert.strictEqual(publicIp("2001:db8::7"), "2001:db8::7");
assert.strictEqual(publicIp(""), "");
assert.strictEqual(publicIp("<html>"), "");
assert.strictEqual(publicIp("deadbeef"), "");

const temp = temperature(`{"text":"<span size='130%' color='#fab387'>X</span> 57°","class":"good","tooltip":"t"}\n`);
assert.deepStrictEqual(temp, { cls: "good", tip: "t", value: 57 });
assert.strictEqual(temperature(""), null);

const links = JSON.stringify([
    { ifname: "lo", addr_info: [{ family: "inet", local: "127.0.0.1", prefixlen: 8, scope: "host" }] },
    { ifname: "eth1", addr_info: [{ family: "inet", local: "192.0.2.24", prefixlen: 24, scope: "global" }] },
    { ifname: "tailscale0", linkinfo: { info_kind: "tun" }, addr_info: [
        { family: "inet", local: "100.92.17.4", prefixlen: 32, scope: "global" },
        { family: "inet6", local: "fd7a:115c:a1e0::4", prefixlen: 128, scope: "global" },
        { family: "inet6", local: "fe80::1", prefixlen: 64, scope: "link" }] },
    { ifname: "wg-work", linkinfo: { info_kind: "wireguard" }, addr_info: [{ family: "inet", local: "10.7.0.2", prefixlen: 32, scope: "global" }] },
    { ifname: "wg-down", linkinfo: { info_kind: "wireguard" }, addr_info: [] },
    { ifname: "wg-home", linkinfo: { info_kind: "wireguard" }, addr_info: [{ family: "inet", local: "10.8.0.2", prefixlen: 24, scope: "global" }] },
    { ifname: "virbr0", linkinfo: { info_kind: "bridge" }, addr_info: [{ family: "inet", local: "192.168.122.1", prefixlen: 24, scope: "global" }] }
]);
assert.deepStrictEqual(tunnels(links), [
    { dev: "wg-home", kind: "wireguard", v4: ["10.8.0.2/24"], v6: [] },
    { dev: "wg-work", kind: "wireguard", v4: ["10.7.0.2/32"], v6: [] },
    { dev: "tailscale0", kind: "tailscale", v4: ["100.92.17.4/32"], v6: ["fd7a:115c:a1e0::4/128"] }
]);
// tailscale down keeps tailscale0 without addresses
assert.deepStrictEqual(tunnels(JSON.stringify([{ ifname: "tailscale0", linkinfo: { info_kind: "tun" }, addr_info: [] }])), []);
assert.deepStrictEqual(tunnels(""), []);

const tsNow = Date.parse("2027-01-01T00:00:00Z");
const tsStatus = tailscale(JSON.stringify({
    BackendState: "Running",
    CurrentTailnet: { Name: "example.org" },
    MagicDNSSuffix: "tail1234.ts.net",
    Health: ["no DERP home"],
    Self: { DNSName: "desk.tail1234.ts.net.", HostName: "Desk", TailscaleIPs: ["fd7a:115c:a1e0::4", "100.92.17.4"], KeyExpiry: "2027-01-10T00:00:00Z" },
    Peer: {
        a: { DNSName: "nas.tail1234.ts.net.", Online: true, Active: true, CurAddr: "192.0.2.9:41641", Relay: "fra", RxBytes: 10, TxBytes: 5 },
        b: { DNSName: "phone.tail1234.ts.net.", Online: true, Active: true, CurAddr: "", Relay: "fra", RxBytes: 900, TxBytes: 100 },
        c: { DNSName: "", HostName: "exit", Online: true, Active: false, ExitNode: true },
        d: { DNSName: "old.tail1234.ts.net.", Online: false, Active: false }
    }
}), tsNow);
assert.deepStrictEqual(tsStatus, {
    state: "Running",
    tailnet: "example.org",
    name: "desk",
    ip: "100.92.17.4",
    exitNode: "exit",
    online: 3,
    total: 4,
    active: [
        { name: "phone", direct: false, relay: "fra", rx: 900, tx: 100 },
        { name: "nas", direct: true, relay: "fra", rx: 10, tx: 5 }
    ],
    health: ["no DERP home"],
    expiry: 9 * 86400000
});
// stopped: no peers, no addresses, no key expiry
const tsStopped = tailscale(JSON.stringify({ BackendState: "Stopped", MagicDNSSuffix: "tail1234.ts.net", Self: { HostName: "desk" }, Peer: null, Health: null }), tsNow);
assert.deepStrictEqual([tsStopped.state, tsStopped.tailnet, tsStopped.name, tsStopped.ip, tsStopped.exitNode, tsStopped.total, tsStopped.expiry],
    ["Stopped", "tail1234.ts.net", "desk", "", "", 0, Infinity]);
assert.strictEqual(tailscale("", tsNow), null);

// freebsd: the shims' real output on vinokur
const bsdFull = battery("POWER_SUPPLY_STATUS=Full\nPOWER_SUPPLY_CAPACITY=100\nPOWER_SUPPLY_CHARGE_FULL=3664000\nPOWER_SUPPLY_CHARGE_NOW=3664000\nPOWER_SUPPLY_CURRENT_NOW=0\nPOWER_SUPPLY_VOLTAGE_MIN_DESIGN=11550000\nPOWER_SUPPLY_VOLTAGE_NOW=12482000\n");
assert.deepStrictEqual(bsdFull, { status: "Full", capacity: 100, timeTo: "Full", watts: 0, energyNow: 42.3192, energyFull: 42.3192 });
assert.strictEqual(
    battery("POWER_SUPPLY_STATUS=Discharging\nPOWER_SUPPLY_CAPACITY=50\nPOWER_SUPPLY_CHARGE_FULL=3672\nPOWER_SUPPLY_CHARGE_NOW=1836\nPOWER_SUPPLY_CURRENT_NOW=918\n").timeTo,
    "Empty in 2 h 0 min",
);
assert.strictEqual(battery("POWER_SUPPLY_STATUS=Not charging\nPOWER_SUPPLY_CAPACITY=80\nPOWER_SUPPLY_CHARGE_FULL=0\nPOWER_SUPPLY_CHARGE_NOW=0\nPOWER_SUPPLY_CURRENT_NOW=0\n").timeTo, "Plugged");
// qs-meminfo prints the ARC size after the meminfo lines, so both arguments are its output
const bsdMemText = "MemTotal:  16006148 kB\nMemFree:   13120416 kB\nSwapTotal: 41943040 kB\nSwapFree:  41943040 kB\nMemAvailable: 13748648 kB\nsize 4 831025832\n";
const bsdMem = memInfo(bsdMemText, bsdMemText);
assert.deepStrictEqual([bsdMem.pct, bsdMem.swapPct, Math.round(bsdMem.arcG * 100), Math.round(bsdMem.availG * 10)], [9, 0, 77, 139]);
assert.deepStrictEqual(backlight("amdgpu_bl0,backlight,100,100%,100\n"), { device: "amdgpu_bl0", percent: 100 });
const bsdTemp = temperature(`{"text":"<span size='130%' color='#fab387'>󰔏</span> 78°","class":"good","tooltip":"CPU die (Tctl)   78°C\\ndev.cpu.*        78.5°C"}\n`);
assert.deepStrictEqual([bsdTemp.cls, bsdTemp.value, bsdTemp.tip.split("\n").length], ["good", 78, 2]);

assert.deepStrictEqual(
    net("kind=wifi\niface=wlan0\naddress=192.168.0.174/24\nwifi=up\nssid=AN-VA\nstrength=91\n"),
    { kind: "wifi", name: "wlan0", address: "192.168.0.174/24", wifiOn: true, ssid: "AN-VA", strength: 91 },
);
assert.deepStrictEqual(
    net("kind=wired\niface=ue0\naddress=10.0.0.2/24\nwifi=up\nssid=Cafe = free\nstrength=40\n"),
    { kind: "wired", name: "ue0", address: "10.0.0.2/24", wifiOn: true, ssid: "Cafe = free", strength: 40 },
);
assert.deepStrictEqual(net("wifi=down\n"), { kind: "", name: "", address: "", wifiOn: false, ssid: "", strength: 0 });
assert.strictEqual(net("").kind, "");

// netstat -ibn -f link; a down interface ends in * and one without a link address has no Address column
assert.deepStrictEqual(netstat([
    "Name             Mtu Network    Address              Ipkts Ierrs Idrop     Ibytes    Opkts Oerrs     Obytes  Coll",
    "lo0            16384 <Link#1>   lo0                   2909     0     0     873983     2734     0     755084     0",
    "wlan0           1500 <Link#2>   20:bd:1d:d7:ca:c1   263422     0     0  283219810   191662     3   34030602     0",
    "tailscale0      1280 <Link#6>   tailscale0          190787     0     0  235136937    81450     0    7857689     0",
    "lagg0*          1500 <Link#9>                            5     0     0        700        3     0        300     0",
    "",
].join("\n")), {
    lo0: { rx: 873983, tx: 755084 },
    wlan0: { rx: 283219810, tx: 34030602 },
    tailscale0: { rx: 235136937, tx: 7857689 },
    lagg0: { rx: 700, tx: 300 },
});
assert.deepStrictEqual(netstat(""), {});

// pactl 17 -f json, one document per line as Sys.qml's reader prints them; field names as pactl prints them
const vol = percent => ({ "front-left": { value: 0, value_percent: `${percent[0]}%`, db: "" }, "front-right": { value: 0, value_percent: `${percent[1]}%`, db: "" } });
const pulseText = [
    { server_name: "pulseaudio", default_sink_name: "oss_output.dsp4", default_source_name: "oss_input.dsp4" },
    [
        { index: 0, name: "oss_output.dsp0", description: "0 - ATI R6xx (HDMI)", mute: false, volume: vol([100, 100]), properties: { "device.icon_name": "audio-card" } },
        { index: 4, name: "oss_output.dsp4", description: "4 - Realtek ALC285 (Internal Analog)", mute: false, volume: vol([50, 40]), properties: { "device.icon_name": "audio-card" } },
    ],
    [
        { index: 5, name: "oss_output.dsp4.monitor", description: "Monitor of 4 - Realtek ALC285 (Internal Analog)", mute: false, volume: vol([100, 100]), properties: { "device.class": "monitor" } },
        { index: 4, name: "oss_input.dsp4", description: "4 - Realtek ALC285 (Internal Analog)", mute: true, volume: vol([32, 32]), properties: {} },
    ],
    [
        { index: 7, driver: "protocol-native.c", sink: 4, mute: false, volume: vol([100, 100]), properties: { "application.name": "qs-probe", "media.name": "/dev/zero" } },
    ],
    [],
].map(doc => JSON.stringify(doc)).join("\n") + "\n";
const audio = pulse(pulseText);
assert.deepStrictEqual([audio.sink, audio.source], ["oss_output.dsp4", "oss_input.dsp4"]);
assert.deepStrictEqual(audio.nodes.map(n => n.key), ["sink 0", "sink 4", "source 5", "source 4", "sink-input 7"]);
const [, bsdSink, , bsdMic, bsdStream] = audio.nodes;
assert.deepStrictEqual(
    [bsdSink.kind, bsdSink.name, bsdSink.description, bsdSink.audio, bsdSink.properties["device.icon-name"]],
    ["sink", "oss_output.dsp4", "4 - Realtek ALC285 (Internal Analog)", { volume: 0.45, muted: false }, "audio-card"],
);
assert.deepStrictEqual([bsdMic.isSink, bsdMic.isStream, bsdMic.audio], [false, false, { volume: 0.32, muted: true }]);
assert.deepStrictEqual(
    [bsdStream.name, bsdStream.description, bsdStream.isSink, bsdStream.isStream, bsdStream.peer, bsdStream.audio.volume],
    ["/dev/zero", "qs-probe", true, true, "sink 4", 1],
);
// no server: pactl prints nothing, so every line is empty
assert.deepStrictEqual(pulse("\n\n\n\n\n"), { sink: "", source: "", nodes: [] });
assert.deepStrictEqual(pulse(""), { sink: "", source: "", nodes: [] });

const apps = [
    { title: "Blender", usage: 0, fields: ["Blender", "3D modeling", ""] },
    { title: "Firefox", usage: 1, fields: ["Firefox", "Web Browser", "browse the web"] },
    { title: "Fire Tool", usage: 9, fields: ["Fire Tool", "", ""] },
    { title: "Web Fire", usage: 0, fields: ["Web Fire", "", ""] },
    { title: "Zen", usage: 5, fields: ["Zen", "Web Browser", ""] },
];
const titles = (query, limit = 10) => rank(apps, query, limit).map(a => a.title);
assert.deepStrictEqual(titles(""), ["Fire Tool", "Zen", "Firefox", "Blender", "Web Fire"]);
assert.deepStrictEqual(titles("fire"), ["Fire Tool", "Firefox", "Web Fire"]);
assert.deepStrictEqual(titles("web browser"), ["Zen", "Firefox"]);
assert.deepStrictEqual(titles("nothing"), []);
assert.deepStrictEqual(titles("", 2), ["Fire Tool", "Zen"]);
assert.strictEqual(titles("c++").length, 0);

assert.deepStrictEqual(
    clipboardItems("12\tfirst\twith tab\n\nbroken line\n3\tsecond\n").map(i => [i.key, i.title]),
    [["12", "first\twith tab"], ["3", "second"]],
);

const emoji = emojiItems("🦰 red hair <small>(ginger, redhead)</small>\n😀 grinning face\n\n");
assert.deepStrictEqual(emoji.map(e => [e.glyph, e.title, e.detail]), [["🦰", "red hair", "ginger, redhead"], ["😀", "grinning face", ""]]);

const notifySource = fs.readFileSync(path.join(__dirname, "../private_desktop/private_notifications/private_Notify.js"), "utf8");
vm.runInThisContext(notifySource.replace(/^\.pragma.*$/m, ""));

assert.strictEqual(sanitizeBody("plain"), "plain");
assert.strictEqual(sanitizeBody("<b>bold</b> and <I>it</I>"), "<b>bold</b> and <i>it</i>");
assert.strictEqual(sanitizeBody('<img src="file:///etc/passwd" alt="x"/>after'), "after");
assert.strictEqual(sanitizeBody('<a href="http://evil">link</a>'), "link");
assert.strictEqual(sanitizeBody("<script>x</script>"), "&lt;script&gt;x&lt;/script&gt;");
assert.strictEqual(sanitizeBody('<b onclick="x">y</b>'), "&lt;b onclick=&quot;x&quot;&gt;y</b>");
assert.strictEqual(sanitizeBody("1 < 2 & 3 > 2"), "1 &lt; 2 &amp; 3 &gt; 2");
assert.strictEqual(sanitizeBody("a &amp; b &lt;img&gt; &#65; &apos;"), "a &amp; b &lt;img&gt; A '");
assert.strictEqual(sanitizeBody("&#60;img src=x&#62;"), "&lt;img src=x&gt;");
assert.strictEqual(sanitizeBody("one\ntwo<br/>three"), "one<br>two<br>three");
assert.strictEqual(sanitizeBody(""), "");
assert.strictEqual(sanitizeBody(undefined), "");

assert.strictEqual(syncKey({ "x-canonical-private-synchronous": "volume" }), "volume");
assert.strictEqual(syncKey({}), "");

// newest first in; one entry per app and sender, critical first, low last
const note = (id, appName, summary, urgency, body = "") => ({ id, appName, desktopEntry: "", summary, body, urgency });
const inbox = [
    note(6, "System", "Updates available", 0, "12 packages"),
    note(5, "Signal", "Mara", 1, "I can bring the harness"),
    note(4, "Mail", "Invoice", 1, "November is ready"),
    note(3, "Signal", "Mara", 1, "Still on for 7?"),
    note(2, "Signal", "Jonas", 1, "Hi"),
    note(1, "Timer", "Tea", 2, "done"),
];
const entries = entriesOf(inbox);
assert.deepStrictEqual(entries.map(e => e.items.map(n => n.id)), [[1], [5, 3], [4], [2], [6]]);
assert.deepStrictEqual(entries.map(e => e.level), ["critical", "normal", "normal", "normal", "low"]);
assert.strictEqual(entries[1].newest.id, 5);
assert.strictEqual(new Set(entries.map(e => e.key)).size, entries.length);
// a sender's critical message never hides in a normal conversation
assert.strictEqual(entriesOf([note(2, "Signal", "Mara", 2), note(1, "Signal", "Mara", 1)]).length, 2);
// the key survives new messages and the loss of old ones
assert.strictEqual(entriesOf(inbox.slice(1, 2))[0].key, entries[1].key);
const found = query => entries.filter(e => matchesEntry(e, query)).map(e => e.newest.id);
assert.deepStrictEqual(found(""), [1, 5, 4, 2, 6]);
assert.deepStrictEqual(found("signal"), [5, 2]);
assert.deepStrictEqual(found("MARA 7"), [5]);
assert.deepStrictEqual(found("nothing"), []);
assert.deepStrictEqual(entriesOf([]), []);

const groups = groupByApp([
    { appName: "Mail", desktopEntry: "", id: 3 },
    { appName: "Chat", desktopEntry: "chat.desktop", id: 2 },
    { appName: "Mail", desktopEntry: "", id: 1 },
]);
assert.deepStrictEqual(groups.map(g => [g.key, g.name, g.items.map(i => i.id)]), [["Mail", "Mail", [3, 1]], ["chat.desktop", "Chat", [2]]]);

assert.strictEqual(ageLabel(30000), "Now");
assert.strictEqual(ageLabel(60000), "1 min ago");
assert.strictEqual(ageLabel(5 * 60000), "5 mins ago");
assert.strictEqual(ageLabel(2 * 3600000), "2 hours ago");
assert.strictEqual(ageLabel(24 * 3600000), "1 day ago");

const durationSource = fs.readFileSync(path.join(__dirname, "../private_desktop/private_notifications/private_Duration.js"), "utf8");
vm.runInThisContext(durationSource.replace(/^\.pragma.*$/m, ""));

assert.strictEqual(parseDuration("5"), 300000);
assert.strictEqual(parseDuration("90"), 5400000);
assert.strictEqual(parseDuration("1:30"), 90000);
assert.strictEqual(parseDuration("0:03"), 3000);
assert.strictEqual(parseDuration("1:00:00"), 3600000);
assert.strictEqual(parseDuration(" 2 "), 120000);
assert.strictEqual(parseDuration(""), 0);
assert.strictEqual(parseDuration("1:75"), 0);
assert.strictEqual(parseDuration("1:2:3:4"), 0);
assert.strictEqual(parseDuration(":"), 0);
assert.strictEqual(parseDuration("abc"), 0);

assert.strictEqual(formatClock(0), "00:00");
assert.strictEqual(formatClock(1), "00:01");
assert.strictEqual(formatClock(90000), "01:30");
assert.strictEqual(formatClock(3661000), "1:01:01");
assert.strictEqual(formatClock(-5), "00:00");

assert.strictEqual(label(300000), "5 min");
assert.strictEqual(label(90000), "1 min 30 s");
assert.strictEqual(label(3600000), "1 h");
assert.strictEqual(label(3000), "3 s");

// November 2026 starts on a Sunday, February 2027 fills exactly four weeks
const november = monthCells(2026, 10);
assert.strictEqual(november.indexOf(1), 6);
assert.strictEqual(november.length, 42);
assert.strictEqual(november[november.indexOf(6) % 7 + 0] !== undefined, true);
assert.strictEqual(november.indexOf(6) % 7, 4);
assert.strictEqual(monthCells(2027, 1).length, 28);

assert.strictEqual(weekNumber(2026, 10, 1), 44);
assert.strictEqual(weekNumber(2026, 10, 2), 45);
assert.strictEqual(weekNumber(2026, 11, 31), 53);
assert.strictEqual(weekNumber(2027, 0, 4), 1);

const todoSource = fs.readFileSync(path.join(__dirname, "../private_desktop/private_notifications/private_Todo.js"), "utf8");
vm.runInThisContext(todoSource.replace(/^\.pragma.*$/m, "").replace(/function pad\(/, "function todoPad("));
vm.runInThisContext(`pad = pad`);

const today = "2026-11-06";
assert.strictEqual(parseDue("", today), "");
assert.strictEqual(parseDue("  ", today), "");
assert.strictEqual(parseDue("24.12", today), "2026-12-24");
assert.strictEqual(parseDue("24.12.", today), "2026-12-24");
assert.strictEqual(parseDue("6.11", today), "2026-11-06");
assert.strictEqual(parseDue("5.11", today), "2027-11-05");
assert.strictEqual(parseDue("1.2.27", today), "2027-02-01");
assert.strictEqual(parseDue("01.02.2028", today), "2028-02-01");
assert.strictEqual(parseDue("2026-12-24", today), "2026-12-24");
assert.strictEqual(parseDue("29.02", today), "2028-02-29");
assert.strictEqual(parseDue("31.04", today), null);
assert.strictEqual(parseDue("29.02.2027", today), null);
assert.strictEqual(parseDue("2026-13-01", today), null);
assert.strictEqual(parseDue("soon", today), null);
assert.strictEqual(parseDue("24", today), null);

assert.strictEqual(addDays("2026-12-31", 1), "2027-01-01");
assert.strictEqual(dueLabel("", today), "");
assert.strictEqual(dueLabel(today, today), "Today");
assert.strictEqual(dueLabel("2026-11-07", today), "Tomorrow");
assert.strictEqual(dueLabel("2026-12-24", today), "24.12");
assert.strictEqual(dueLabel("2027-01-02", today), "02.01.2027");

const todos = [
    { id: 1, text: "undated", due: "", done: false },
    { id: 2, text: "finished", due: "2026-01-01", done: true },
    { id: 3, text: "later", due: "2026-12-24", done: false },
    { id: 4, text: "overdue", due: "2026-11-01", done: false },
    { id: 5, text: "soon", due: "2026-12-24", done: false },
];
assert.deepStrictEqual(sortTodos(todos).map(t => t.id), [4, 3, 5, 1, 2]);
assert.strictEqual(todos[0].id, 1);
assert.deepStrictEqual(dueMarks(todos, today), { "2026-12-24": "open", "2026-11-01": "overdue" });
assert.strictEqual(nextId(todos), 6);
assert.strictEqual(nextId([]), 1);
assert.deepStrictEqual(dueToday(todos, today).map(t => t.id), [4]);
assert.deepStrictEqual(dueToday(todos, "2026-12-24").map(t => t.id), [4, 3, 5]);
assert.strictEqual(reminderBody(dueToday(todos, today), today), "overdue (overdue 01.11)");

const nb = "\u00a0";
const mark = text => `<font color="R">${text}</font>`;
assert.strictEqual(highlight("Zen Browser", "zen", "R"), `${mark("Zen")}${nb}Browser`);
assert.strictEqual(highlight("Zen Browser", "BROW", "R"), `Zen${nb}${mark("Brow")}ser`);
assert.strictEqual(highlight("Zen Browser", "zen brow", "R"), `${mark("Zen")}${nb}${mark("Brow")}ser`);
assert.strictEqual(highlight("banana", "an", "R"), `b${mark("anan")}a`);
assert.strictEqual(highlight("Firefox", "x y", "R"), `Firefo${mark("x")}`);
assert.strictEqual(highlight("Zen", "", "R"), "Zen");
assert.strictEqual(highlight("", "zen", "R"), "");
assert.strictEqual(highlight(undefined, "zen", "R"), "");
// clipboard previews are untrusted: no markup may survive
assert.strictEqual(highlight('<img src="x">&', "", "R"), `&lt;img${nb}src=&quot;x&quot;&gt;&amp;`);
assert.strictEqual(highlight("<b>", "b", "R"), `&lt;${mark("b")}&gt;`);
assert.strictEqual(highlight("a  b\tc", "", "R"), `a${nb}${nb}b${nb}c`);

assert.strictEqual(iconUrl("/tmp/signal/icon.png"), "file:///tmp/signal/icon.png");
assert.strictEqual(iconUrl("file:///tmp/a.png"), "file:///tmp/a.png");
assert.strictEqual(iconUrl("signal-desktop"), "");
assert.strictEqual(iconUrl(""), "");

assert.strictEqual(nmTunnel("Wired connection 3:802-3-ethernet\nvdi-test:wireguard\ntailscale0:tun\n"), "vdi-test");
assert.strictEqual(nmTunnel("office\\:vpn:vpn\n"), "office:vpn");
assert.strictEqual(nmTunnel("tailscale0:tun\nlo:loopback\n"), "");
assert.strictEqual(nmTunnel(""), "");

console.log("parse-check ok");
