import { BrowserWindow, DidCreateWindowDetails, HandlerDetails, ipcMain, WindowOpenHandlerResponse } from "electron";
import { IPC_GET_NUMBER_OF_OTHERS_TO_OPEN, OTHER_FRAME_NAME_REGEX, OTHER_FRAME_PREFIX } from "./ipc/channels";
import { MainMonitor } from "./monitor/MainMonitor";
import { IMonitorFactory } from "./monitor/MonitorFactory";
import { MultiMonitorFactory } from "./MultiMonitorFactory";

const mainMonitorWebContentsRegistry = new Map<number, number>();
let ipcRegistered = false;

function ensureIpcRegistered(): void {
    if (ipcRegistered) {
        return;
    }
    ipcRegistered = true;

    ipcMain.on(IPC_GET_NUMBER_OF_OTHERS_TO_OPEN, (event) => {
        event.returnValue = mainMonitorWebContentsRegistry.get(event.sender.id);
    });
}

export interface IMultiMonitor {
    readonly monitors: BrowserWindow[];

    openUrl(url: string, numberOfMonitors: number): Promise<void>;
    destroyAllMonitors(): void;
}

export class MultiMonitor implements IMultiMonitor {
    private static _instance: IMultiMonitor | null = null;

    public static get instance(): IMultiMonitor {
        if (!MultiMonitor._instance) {
            MultiMonitor._instance = new MultiMonitorFactory().create();
        }
        return MultiMonitor._instance;
    }

    private _mainMonitor: MainMonitor | null;
    private _otherMonitors: BrowserWindow[];
    private _mainWebContentsId: number | null;
    private _pendingOtherMonitorChecks: Array<() => boolean>;

    constructor(
        private readonly monitorFactory: IMonitorFactory
    ) {
        this._otherMonitors = [];
        this._mainMonitor = null;
        this._mainWebContentsId = null;
        this._pendingOtherMonitorChecks = [];
    }

    get monitors(): BrowserWindow[] {
        if (!this._mainMonitor) return [...this._otherMonitors];
        return [this._mainMonitor, ...this._otherMonitors];
    }

    async openUrl(url: string, numberOfMonitors: number): Promise<void> {
        if (!Number.isInteger(numberOfMonitors) || numberOfMonitors < 1) {
            throw new Error("numberOfMonitors should be an integer and at least 1");
        }

        ensureIpcRegistered();

        const numberOfOthersToOpen = numberOfMonitors - 1;
        const newMainMonitor = this.monitorFactory.createMain(numberOfOthersToOpen);
        const mainWebContentsId = newMainMonitor.webContents.id;

        const previousMonitors = this.monitors;
        const previousMainWebContentsId = this._mainWebContentsId;

        this._mainMonitor = newMainMonitor;
        this._otherMonitors = [];
        this._mainWebContentsId = mainWebContentsId;
        mainMonitorWebContentsRegistry.set(mainWebContentsId, numberOfOthersToOpen);
        this.resolvePendingOtherMonitors();

        // Destroy previous monitors after creating the new main monitor so
        // Electron does not emit 'window-all-closed' while switching URLs/monitors.
        if (previousMainWebContentsId !== null) {
            mainMonitorWebContentsRegistry.delete(previousMainWebContentsId);
        }
        for (const monitor of previousMonitors) {
            if (!monitor.isDestroyed()) {
                monitor.destroy();
            }
        }

        let createdOtherMonitorsCount = 0;

        newMainMonitor.on("closed", () => {
            mainMonitorWebContentsRegistry.delete(mainWebContentsId);
            if (this._mainWebContentsId === mainWebContentsId) {
                this._mainWebContentsId = null;
                this._mainMonitor = null;
            }
            this.resolvePendingOtherMonitors();
        });

        newMainMonitor.webContents.setWindowOpenHandler(this.onWindowOpen);
        newMainMonitor.webContents.on("did-create-window", (browserWindow, details) => {
            if (this._mainMonitor !== newMainMonitor) {
                return;
            }
            if (!details.frameName.startsWith(OTHER_FRAME_PREFIX)) {
                return;
            }
            createdOtherMonitorsCount++;
            this.attachOtherMonitor(newMainMonitor, browserWindow, details);
        });

        let pendingCheck: (() => boolean) | null = null;
        const otherMonitorsCreated = numberOfOthersToOpen > 0
            ? new Promise<void>((resolve) => {
                const check = (): boolean => {
                    if (
                        createdOtherMonitorsCount >= numberOfOthersToOpen
                        || this._mainMonitor !== newMainMonitor
                        || newMainMonitor.isDestroyed()
                    ) {
                        resolve();
                        return true;
                    }
                    return false;
                };
                if (!check()) {
                    pendingCheck = check;
                    this._pendingOtherMonitorChecks.push(check);
                }
            })
            : Promise.resolve();

        try {
            await newMainMonitor.loadURL(url);
            await otherMonitorsCreated;
        } finally {
            if (pendingCheck) {
                this._pendingOtherMonitorChecks = this._pendingOtherMonitorChecks.filter(c => c !== pendingCheck);
            }
        }
    }

    destroyAllMonitors() {
        if (this._mainWebContentsId !== null) {
            mainMonitorWebContentsRegistry.delete(this._mainWebContentsId);
            this._mainWebContentsId = null;
        }

        const { monitors } = this;

        for (const monitor of monitors) {
            if (!monitor.isDestroyed()) {
                monitor.destroy();
            }
        }

        this._mainMonitor = null;
        this._otherMonitors = [];
        this.resolvePendingOtherMonitors();
    }

    private onWindowOpen = (details: HandlerDetails): WindowOpenHandlerResponse => {
        console.debug(`on mainMonitor window open - url: ${ details.url } - frameName: ${ details.frameName }`);

        if (!details.frameName.startsWith(OTHER_FRAME_PREFIX)) {
            console.debug(`we're not interested in frame ${ details.frameName } since it doesn't start with '${ OTHER_FRAME_PREFIX }'`);
            return {
                action: "allow",
                overrideBrowserWindowOptions: {
                    webPreferences: {
                        contextIsolation: true,
                        nodeIntegration: false,
                        sandbox: true
                    }
                }
            };
        }

        const indexMatch = details.frameName.match(OTHER_FRAME_NAME_REGEX);
        const index = indexMatch ? Number(indexMatch[1]) : this._otherMonitors.length;

        return {
            action: "allow",
            overrideBrowserWindowOptions: this.monitorFactory.createOtherOptions(index)
        };
    };

    private attachOtherMonitor(mainMonitor: MainMonitor, browserWindow: BrowserWindow, details: DidCreateWindowDetails) {
        console.debug(`on mainMonitor 'did-create-window' - url: ${ details.url } - frameName: ${ details.frameName }`);

        this.addOtherMonitor(browserWindow);

        browserWindow.on("closed", () => {
            this._otherMonitors = this._otherMonitors.filter(m => m !== browserWindow);
        });

        let domLoaded = false;
        browserWindow.webContents.on("dom-ready", () => {
            domLoaded = true;
        });

        browserWindow.webContents.on("will-navigate", (e, url) => {
            if (this._mainMonitor !== mainMonitor || mainMonitor.isDestroyed()) return;
            if (mainMonitor.webContents.getURL() === url && !domLoaded)
                return; // only pass the same url to the mainMonitor when the dom was already loaded
            console.info("Other window received url navigation which it will send to the main window:", url);
            e.preventDefault();
            domLoaded = false;
            mainMonitor.loadURL(url).catch((err) => {
                console.error("Failed to navigate main monitor to URL:", url, err);
            });
        });
    }

    private addOtherMonitor(monitor: BrowserWindow) {
        if (!this._otherMonitors.includes(monitor)) {
            this._otherMonitors.push(monitor);
        }
        this.resolvePendingOtherMonitors();
    }

    private resolvePendingOtherMonitors() {
        this._pendingOtherMonitorChecks = this._pendingOtherMonitorChecks.filter(check => !check());
    }
}
