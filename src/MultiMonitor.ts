import { BrowserWindow, DidCreateWindowDetails, HandlerDetails, ipcMain, WindowOpenHandlerResponse } from "electron";
import { IPC_GET_NUMBER_OF_OTHERS_TO_OPEN } from "./ipc/channels";
import { MainMonitor } from "./monitor/MainMonitor";
import { IMonitorFactory } from "./monitor/MonitorFactory";
import { MultiMonitorFactory } from "./MultiMonitorFactory";

const OTHER_FRAME_PREFIX = "MM-other";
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
        if (numberOfMonitors < 1)
            throw new Error("numberOfMonitors should be at least 1");

        ensureIpcRegistered();

        const previousMonitors = this.monitors;
        const previousMainWebContentsId = this._mainWebContentsId;
        this._mainMonitor = null;
        this._otherMonitors = [];
        this._mainWebContentsId = null;
        this.resolvePendingOtherMonitors();

        const numberOfOthersToOpen = numberOfMonitors - 1;
        this._mainMonitor = this.monitorFactory.createMain(numberOfOthersToOpen);

        const mainWebContentsId = this._mainMonitor.webContents.id;
        this._mainWebContentsId = mainWebContentsId;
        mainMonitorWebContentsRegistry.set(mainWebContentsId, numberOfOthersToOpen);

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

        this._mainMonitor.on("closed", () => {
            mainMonitorWebContentsRegistry.delete(mainWebContentsId);
            if (this._mainWebContentsId === mainWebContentsId) {
                this._mainWebContentsId = null;
                this._mainMonitor = null;
            }
            this.resolvePendingOtherMonitors();
        });

        this._mainMonitor.webContents.setWindowOpenHandler(this.onWindowOpen);
        this._mainMonitor.webContents.on("did-create-window", this.onDidCreateWindow);

        const otherMonitorsCreated = numberOfOthersToOpen > 0
            ? new Promise<void>((resolve) => {
                const check = (): boolean => {
                    if (this._otherMonitors.length >= numberOfOthersToOpen || !this._mainMonitor || this._mainMonitor.isDestroyed()) {
                        resolve();
                        return true;
                    }
                    return false;
                };
                if (!check()) {
                    this._pendingOtherMonitorChecks.push(check);
                }
            })
            : Promise.resolve();

        await this._mainMonitor.loadURL(url);
        await otherMonitorsCreated;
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
            return { action: "allow" };
        }

        const indexMatch = details.frameName.match(/^MM-other-(\d+)$/);
        const index = indexMatch ? Number(indexMatch[1]) : this._otherMonitors.length;

        return {
            action: "allow",
            overrideBrowserWindowOptions: this.monitorFactory.createOtherOptions(index)
        };
    };

    private onDidCreateWindow = (browserWindow: BrowserWindow, details: DidCreateWindowDetails) => {
        console.debug(`on mainMonitor 'did-create-window' - url: ${ details.url } - frameName: ${ details.frameName }`);

        if (!details.frameName.startsWith(OTHER_FRAME_PREFIX)) {
            return;
        }

        this.addOtherMonitor(browserWindow);

        browserWindow.on("closed", () => {
            this._otherMonitors = this._otherMonitors.filter(m => m !== browserWindow);
        });

        let domLoaded = false;
        browserWindow.webContents.on("dom-ready", () => {
            domLoaded = true;
        });

        browserWindow.webContents.on("will-navigate", (e, url) => {
            const mainMonitor = this._mainMonitor;
            if (!mainMonitor || mainMonitor.isDestroyed()) return;
            if (mainMonitor.webContents.getURL() === url && !domLoaded)
                return; //only pass the same url to the mainMonitor when the dom was already loaded
            console.info("Other window received url navigation which it will send to the main window:", url);
            e.preventDefault();
            domLoaded = false;
            mainMonitor.loadURL(url);
        });
    };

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
