import { BrowserWindowConstructorOptions } from "electron";
import path from "path";
import { MainMonitor } from "./MainMonitor";

export interface IMonitorFactory {
    createMain(numberOfOthersToOpen: number): MainMonitor;

    createOtherOptions(index: number): BrowserWindowConstructorOptions;
}

export class MonitorFactory implements IMonitorFactory {

    createMain(numberOfOthersToOpen: number): MainMonitor {
        const rank = 0;
        const browserWindowOptions: BrowserWindowConstructorOptions = {
            x: 0,
            y: 0,
            width: 1280,
            height: 1024,
            minWidth: 600,
            minHeight: 600,
            resizable: true,
            movable: true,
            titleBarStyle: "default",
            backgroundColor: "#FFFFFF",
            title: `Multi Monitor #${ rank }`,
            webPreferences: {
                contextIsolation: false,
                nodeIntegration: false,
                sandbox: false,
                preload: path.join(__dirname, "../preload/Main.js")
            }
        };

        return new MainMonitor(numberOfOthersToOpen, browserWindowOptions);
    }

    createOtherOptions(index: number): BrowserWindowConstructorOptions {
        return {
            x: 1280,
            y: 0,
            width: 1280,
            height: 1024,
            minWidth: 600,
            minHeight: 600,
            resizable: true,
            movable: true,
            titleBarStyle: "default",
            backgroundColor: "#FFFFFF",
            title: `Multi Monitor #${ index + 1 }`,
            webPreferences: {
                contextIsolation: false,
                nodeIntegration: false,
                sandbox: false,
                preload: path.join(__dirname, "../preload/Main.js")
            }
        };
    }
}
