//@ pragma UseQApplication
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Mpris
import Quickshell.Services.Pam
import Quickshell.Wayland
import qs.bar
import qs.lock
import qs.theme
import "bar/Parse.js" as Parse

// Runs as its own process (qs-lock), so a restart of the bar can never touch an active lock.
ShellRoot {
    id: root

    property string password: ""
    property string status: ""
    property bool failed: false
    property int attempts: 0
    property bool unlocking: false
    property bool capsLock: false
    // written by the shell, which owns the notification server
    property int unread: 0
    // full name as niri reports it, like "English (US)"
    property string layout: ""
    // niri only reports names; the code in brackets wins, else the language's own
    readonly property string layoutCode: /\(([A-Za-z]{2,3})\)/.exec(layout)?.[1].toLowerCase() ?? ({ Danish: "dk", Dutch: "nl", English: "en", Finnish: "fi", French: "fr", German: "de", Italian: "it", Norwegian: "no", Polish: "pl", Portuguese: "pt", Russian: "ru", Spanish: "es", Swedish: "se" })[layout.split(" ")[0]] ?? layout.slice(0, 2).toLowerCase()
    // freebsd: the styles read these here instead of off Sys, which would start every bar poller
    // and a pipewire client (no server here) inside the locker. Same shapes as Sys
    property var battery: null
    property var net: null
    readonly property var netDevice: net?.kind ? { name: net.name } : null
    readonly property var wifi: net?.kind === "wifi" ? { name: net.ssid } : null
    readonly property int wifiStrength: wifi ? net.strength : 0
    readonly property var player: {
        const players = Mpris.players.values;
        const isProxy = p => p.dbusName.endsWith(".playerctld");
        const real = players.filter(p => !isProxy(p));
        return real.find(p => p.isPlaying) ?? players.find(p => isProxy(p) && p.identity) ?? real[0] ?? null;
    }

    function submit() {
        if (pam.active || password === "") return;
        failed = false;
        status = "";
        pam.start();
    }

    // freebsd: no caps-lock led in sysfs, so it is read off the typed letter (shift inverts caps)
    function checkCapsLock(event) {
        if (event.key === Qt.Key_CapsLock) capsLock = !capsLock;
        else if (event.text.toUpperCase() !== event.text.toLowerCase()) capsLock = (event.text === event.text.toUpperCase()) !== !!(event.modifiers & Qt.ShiftModifier);
    }

    PamContext {
        id: pam

        // freebsd: no quickshell-lock service, reuse the unix-selfauth stack (setuid helper, as hyprlock).
        // 0.3.1 wants <configDirectory>/<config> to exist, then calls pam_start(config), which searches /usr/local/etc/pam.d
        configDirectory: "/usr/local/etc/pam.d"
        config: "unix-selfauth"

        onResponseRequiredChanged: {
            if (responseRequired) respond(root.password);
        }
        onMessageChanged: {
            if (message && !responseRequired) root.status = message;
        }
        onCompleted: result => {
            if (result === PamResult.Success) {
                root.unlocking = true;
                unlockTimer.start();
                return;
            }
            root.attempts += 1;
            root.failed = true;
            root.status = `Authentication failed (${root.attempts})`;
            root.password = "";
        }
        onError: error => {
            root.failed = true;
            root.status = `Authentication error: ${PamError.toString(error)}`;
            root.password = "";
        }
    }

    // the fade-out plays before the compositor reveals the desktop
    Timer {
        id: unlockTimer

        interval: 280
        onTriggered: {
            lock.locked = false;
            quitTimer.start();
        }
    }

    Timer {
        id: quitTimer

        interval: 100
        onTriggered: Qt.quit()
    }

    // ponytail: polled, no devd socket like Sys has; 10 s is soon enough behind a lock
    Timer {
        interval: 10000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: {
            batteryProc.running = true;
            netProc.running = true;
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
        id: netProc

        command: [Tools.net]
        stdout: StdioCollector {
            onStreamFinished: root.net = Parse.net(text)
        }
    }

    FileView {
        id: unreadFile

        path: `${Quickshell.env("XDG_RUNTIME_DIR")}/quickshell-lock-unread`
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.unread = parseInt(text()) || 0
    }

    Process {
        command: ["niri", "msg", "-j", "keyboard-layouts"]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const layouts = JSON.parse(text);
                    root.layout = layouts.names[layouts.current_idx] ?? "";
                } catch (e) {}
            }
        }
    }

    WlSessionLock {
        id: lock

        locked: true

        WlSessionLockSurface {
            id: surface

            color: "black"

            Loader {
                anchors.fill: parent
                focus: true
                // without a surface there would be no way to unlock, so classic steps in for a style that fails
                Component.onCompleted: {
                    for (const file of [SessionStyle.lockFile, "LockSurface"])
                        if (!item?.ctx) setSource(Qt.resolvedUrl(`lock/${file}.qml`), { ctx: root });
                }
            }
        }
    }
}
