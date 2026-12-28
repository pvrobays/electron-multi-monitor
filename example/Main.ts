import { app } from "electron";
import path from "path";
import { pathToFileURL } from "url";
import { IMultiMonitor, MultiMonitor } from "electron-multi-monitor";

const numberOfWindowsToOpen = 2;

let multiMonitor: IMultiMonitor | null = null;

function onReady() {
    console.log("app ready");

    multiMonitor = MultiMonitor.instance;

    const url = pathToFileURL(path.join(__dirname, "../app/index.html")).toString();

    multiMonitor.openUrl(url, numberOfWindowsToOpen).then(() => {
        console.log(`Monitor windows are opened & loaded! (${ multiMonitor?.monitors.length } windows)`);
    }).catch((err) => {
        console.error("Failed to open multi-monitor URL:", err);
    });
}

app.whenReady().then(onReady);

app.on("window-all-closed", function() {
    if (process.platform !== "darwin") {
        app.quit();
    }

    multiMonitor = null;
});

app.on("activate", function() {
    if (multiMonitor === null) {
        onReady();
    }
});
