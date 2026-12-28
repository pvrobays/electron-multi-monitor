import { ipcRenderer } from "electron";
import { ElectronMultiMonitor } from "../browser/ElectronMultiMonitor";
import { IPC_GET_NUMBER_OF_OTHERS_TO_OPEN, OTHER_FRAME_PREFIX } from "../ipc/channels";

console.warn("Loading preload/Main.js...");

const numberOfOthersToOpen: number | undefined = ipcRenderer.sendSync(IPC_GET_NUMBER_OF_OTHERS_TO_OPEN);

if (typeof numberOfOthersToOpen === "number") {
    console.log("🔳 Main monitor");

    const numberOfMonitors = numberOfOthersToOpen + 1;
    const electronMultiMonitor = new ElectronMultiMonitor(window, numberOfMonitors);
    window.electronMultiMonitor = electronMultiMonitor;

    const { href } = window.location;
    for (let i = 0; i < numberOfOthersToOpen; i++) {
        window.open(href, `${ OTHER_FRAME_PREFIX }-${ i }`);
    }
} else if (window.name.startsWith(OTHER_FRAME_PREFIX)) {
    console.log("🔳 Other monitor");

    const register = () => {
        if (!window.opener) {
            throw new Error("This should be an 'other monitor' but there's no window.opener defined! Can't connect the multiple monitors!");
        }

        const opener = window.opener as Window;
        const { electronMultiMonitor } = opener;
        if (!electronMultiMonitor) {
            throw new Error("This should be an 'other monitor' but the window.opener has no 'electronMultiMonitor' object! Can't connect the multiple monitors!");
        }

        window.mainWindow = electronMultiMonitor.registerOtherMonitor(window);
    };

    if (document.readyState === "loading") {
        window.addEventListener("DOMContentLoaded", register, { once: true });
    } else {
        register();
    }
}

console.warn("Loaded preload/Main.js...");
