pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Mpris
import "Parse.js" as Parse

Singleton {
    id: root

    property bool idleInhibited: false

    property real cpu: 0
    property var cpuUsage: []
    property real load: 0
    property var cpuPrevious: null
    property var mem: Parse.memInfo("")
    property var temp: null
    property var battery: null
    property var backlight: null

    property int backlightTarget: 0
    // picked in the bar's media card; while it runs, the bar, the lock screen and the notifications follow it
    property var chosen: null
    // shown instead of the real one in the style pictures
    property var samplePlayer: null
    readonly property var player: {
        if (samplePlayer) return samplePlayer;
        const players = Mpris.players.values;
        if (chosen && players.includes(chosen)) return chosen;
        const isProxy = p => p.dbusName.endsWith(".playerctld");
        const real = players.filter(p => !isProxy(p));
        // playerctld follows whatever was active last, often a muted browser video, while music plays elsewhere
        return real.find(p => p.isPlaying) ?? players.find(p => isProxy(p) && p.identity) ?? real[0] ?? null;
    }
    // freebsd: pulseaudio through pactl, there is no pipewire server here. PulseNode stands in for PwNode:
    // every sink, source and stream, the objects kept while pactl reports them
    property var audioNodes: []
    property var touched: ({})
    property var pactlPending: ({})
    property string defaultSink: ""
    property string defaultSource: ""
    readonly property var sink: audioNodes.find(n => n.kind === "sink" && n.name === defaultSink) ?? null
    readonly property var source: audioNodes.find(n => n.kind === "source" && n.name === defaultSource) ?? null

    // freebsd: no NetworkManager; qs-net (route and ifconfig) gives the uplink, shaped like the Networking objects
    // the readers use. netDevice changes only with the uplink, Net refreshes on it
    property var net: null
    property var netDevice: null
    readonly property var wifi: net?.kind === "wifi" ? { name: net.ssid, signalStrength: net.strength / 100 } : null
    readonly property int wifiStrength: Math.round((wifi?.signalStrength ?? 0) * 100)
    // systemd-run keeps apps out of this service's cgroup and away from Quickshell's Qt wrapper env
    function launch(args) {
        Quickshell.execDetached([Tools.systemdRun, "--user", "--collect", "--quiet", "--no-block", ...args]);
    }

    function setBacklight(percent) {
        backlightTarget = percent;
        backlightThrottle.start();
    }

    function refreshNet() {
        netProc.running = true;
    }

    // a drag sets many volumes a second: one pactl per node every 40 ms
    function setVolume(node, volume) {
        touched[node.key] = Date.now();
        pactlPending[node.key] = [Tools.pactl, `set-${node.kind}-volume`, node.index, `${Math.round(Math.max(0, volume) * 100)}%`];
        pactlThrottle.start();
    }

    function setMuted(node, muted) {
        touched[node.key] = Date.now();
        Quickshell.execDetached([Tools.pactl, `set-${node.kind}-mute`, node.index, muted ? "1" : "0"]);
    }

    function readPulse(text) {
        const pulse = Parse.pulse(text);
        const now = Date.now();
        const kept = {};
        for (const n of audioNodes) kept[n.key] = n;
        const nodes = pulse.nodes.map(data => {
            const node = kept[data.key] ?? pulseNode.createObject(root, { key: data.key, kind: data.kind, index: data.index });
            delete kept[data.key];
            node.name = data.name;
            node.description = data.description;
            if (JSON.stringify(node.properties) !== JSON.stringify(data.properties)) node.properties = data.properties;
            node.isSink = data.isSink;
            node.isStream = data.isStream;
            node.peer = data.peer;
            // our own writes come back in order; the older ones would pull a dragged slider back
            if (now - (touched[data.key] ?? 0) > 500) {
                node.audio.syncing = true;
                node.audio.volume = data.audio.volume;
                node.audio.muted = data.audio.muted;
                node.audio.syncing = false;
            }
            return node;
        });
        // a new list only when a node came or went, so a dragged slider keeps its delegate
        if (nodes.length !== audioNodes.length || nodes.some((n, i) => n !== audioNodes[i])) audioNodes = nodes;
        defaultSink = pulse.sink;
        defaultSource = pulse.source;
        for (const key in kept) kept[key].destroy(1000);
    }

    function setDefault(node) {
        if (node.kind === "sink") defaultSink = node.name;
        else defaultSource = node.name;
        Quickshell.execDetached([Tools.pactl, `set-default-${node.kind}`, node.name]);
    }

    function refreshPower() {
        batteryProc.running = true;
        backlightProc.running = true;
    }

    function stepBacklight(steps) {
        Quickshell.execDetached([Tools.brightnessctl, "set", steps > 0 ? `+${steps * 5}%` : `${-steps * 5}%-`]);
        // freebsd: backlight(8) raises no devd event, so read it back ourselves
        udevDebounce.restart();
    }

    Timer {
        id: backlightThrottle

        interval: 40
        onTriggered: {
            Quickshell.execDetached([Tools.brightnessctl, "set", `${root.backlightTarget}%`]);
            // freebsd: see stepBacklight
            udevDebounce.restart();
        }
    }

    Timer {
        id: pactlThrottle

        interval: 40
        onTriggered: {
            for (const command of Object.values(root.pactlPending)) Quickshell.execDetached(command);
            root.pactlPending = {};
        }
    }

    // freebsd: a pulseaudio sink, source or stream with the PwNode properties the readers use. Writes to
    // audio.volume and audio.muted go out through pactl, what pactl reports comes in with syncing set
    component PulseNode: QtObject {
        id: node

        required property string key
        required property string kind
        // what pactl takes to name it
        required property string index
        property string name
        property string description
        property var properties: ({})
        property bool isSink
        property bool isStream
        // the key of the device a stream plays to or records from
        property string peer
        readonly property QtObject audio: QtObject {
            property real volume
            property bool muted
            property bool syncing: false

            onVolumeChanged: if (!syncing) root.setVolume(node, volume)
            onMutedChanged: if (!syncing) root.setMuted(node, muted)
        }
    }

    Component {
        id: pulseNode

        PulseNode {}
    }

    // freebsd: pactl subscribe stands in for the pipewire node signals. The loop outlives
    // pulseaudio restarts, and its "start" line reads the state on every (re)connect.
    // LC_ALL=C: pactl gettext-translates the event lines (and the JSON "db" strings)
    // pictures.qml reads once, a subscription would outlive it
    Process {
        command: Quickshell.env("QS_PICTURES_DIR") ? ["echo", "start"] : ["sh", "-c", "while :; do echo start; LC_ALL=C \"$0\" subscribe; sleep 2; done", Tools.pactl]
        running: true
        stdout: SplitParser {
            onRead: line => {
                if (line === "start" || / on (sink|source|server)/.test(line)) pulseDebounce.restart();
            }
        }
    }

    Timer {
        id: pulseDebounce

        interval: 50
        // a read under way may predate this change, so wait for it
        onTriggered: {
            if (pulseProc.running) pulseDebounce.restart();
            else pulseProc.running = true;
        }
    }

    // one document per line; tr because pactl prints its JSON without a newline
    Process {
        id: pulseProc

        command: ["sh", "-c", "for q in info 'list sinks' 'list sources' 'list sink-inputs' 'list source-outputs'; do LC_ALL=C \"$0\" -f json $q | tr -d '\\n'; echo; done", Tools.pactl]
        stdout: StdioCollector {
            onStreamFinished: root.readPulse(text)
        }
    }

    FileView {
        id: statFile

        // freebsd: linprocfs, same format as linux /proc
        path: "/compat/linux/proc/stat"
        onLoaded: {
            const samples = Parse.cpuSamples(text());
            if (root.cpuPrevious) {
                root.cpuUsage = Parse.cpuUsage(root.cpuPrevious, samples);
                root.cpu = root.cpuUsage[0].percent;
            }
            root.cpuPrevious = samples;
        }
    }

    FileView {
        id: loadFile

        path: "/compat/linux/proc/loadavg"
        onLoaded: root.load = parseFloat(text())
    }

    // freebsd: linprocfs meminfo has no MemAvailable and there is no spl kstat; qs-meminfo adds both
    Process {
        id: memProc

        command: [Tools.meminfo]
        stdout: StdioCollector {
            onStreamFinished: root.mem = Parse.memInfo(text, text)
        }
    }

    Timer {
        interval: 3000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: {
            statFile.reload();
            loadFile.reload();
        }
    }

    Timer {
        interval: 5000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: {
            memProc.running = true;
            netProc.running = true;
            tempProc.running = true;
        }
    }

    Timer {
        interval: 30000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: root.refreshPower()
    }

    Process {
        id: tempProc

        command: [Tools.temperature]
        stdout: StdioCollector {
            onStreamFinished: root.temp = Parse.temperature(text)
        }
    }

    Process {
        id: netProc

        command: [Tools.net]
        stdout: StdioCollector {
            onStreamFinished: {
                const net = Parse.net(text);
                if (net.kind !== (root.net?.kind ?? "") || net.name !== root.net?.name) root.netDevice = net.kind ? { name: net.name, type: net.kind } : null;
                root.net = net;
            }
        }
    }

    Process {
        id: batteryProc

        command: [Tools.battery]
        stdout: StdioCollector {
            onStreamFinished: root.battery = Parse.battery(text)
        }
    }

    Process {
        id: backlightProc

        command: [Tools.brightnessctl, "-m"]
        stdout: StdioCollector {
            onStreamFinished: root.backlight = Parse.backlight(text)
        }
    }

    Timer {
        id: udevDebounce

        interval: 80
        onTriggered: root.refreshPower()
    }

    // freebsd: devd stands in for udevadm. ACAD is the charger, CMBAT the battery, Video is acpi_video
    // moving the backlight for the Fn keys ("!system=ACPI subsystem=ACAD type=... notify=0x01")
    // ponytail: no reconnect if devd restarts, the 30 s poll still covers it
    Socket {
        path: "/var/run/devd.pipe"
        connected: true
        parser: SplitParser {
            onRead: line => {
                if (/ subsystem=(ACAD|CMBAT|Video)\b/.test(line)) udevDebounce.restart();
            }
        }
    }
}
