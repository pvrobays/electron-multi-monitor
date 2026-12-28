import { OTHER_FRAME_NAME_REGEX } from "../ipc/channels";
import { IOtherMonitor, OtherMonitor } from "./OtherMonitor";

export interface IElectronMultiMonitor {
    readonly mainWindow: Window;
    readonly otherMonitors: IOtherMonitor[];
    readonly numberOfMonitors: number;
    readonly isReady: boolean;
    readonly ready: Promise<IElectronMultiMonitor>;
    onReady?: (electronMultiMonitor: IElectronMultiMonitor) => void;

    registerOtherMonitor(window: Window): Window;
}

export class ElectronMultiMonitor implements IElectronMultiMonitor {
    readonly otherMonitors: IOtherMonitor[];
    readonly ready: Promise<IElectronMultiMonitor>;

    private _isReady = false;
    private _onReady?: (electronMultiMonitor: IElectronMultiMonitor) => void;
    private _resolveReady!: (electronMultiMonitor: IElectronMultiMonitor) => void;

    constructor(
        public readonly mainWindow: Window,
        public readonly numberOfMonitors: number
    ) {
        this.otherMonitors = [];
        this.ready = new Promise<IElectronMultiMonitor>((resolve) => {
            this._resolveReady = resolve;
        });

        if (numberOfMonitors <= 1) {
            this.markReady();
        }
    }

    get isReady(): boolean {
        return this._isReady;
    }

    get onReady(): ((electronMultiMonitor: IElectronMultiMonitor) => void) | undefined {
        return this._onReady;
    }

    set onReady(callback: ((electronMultiMonitor: IElectronMultiMonitor) => void) | undefined) {
        this._onReady = callback;
        if (this._isReady && callback) {
            queueMicrotask(() => callback(this));
        }
    }

    private static getMonitorOrderIndex(win: Window): number | null {
        const name = typeof win.name === "string" ? win.name : "";
        const match = name.match(OTHER_FRAME_NAME_REGEX);
        return match ? Number(match[1]) : null;
    }

    registerOtherMonitor(window: Window): Window {
        if (this.otherMonitors.some(monitor => monitor.window === window)) {
            return this.mainWindow;
        }

        const otherMonitor = new OtherMonitor(window);
        this.otherMonitors.push(otherMonitor);

        if (this.otherMonitors.every(monitor => ElectronMultiMonitor.getMonitorOrderIndex(monitor.window) !== null)) {
            this.otherMonitors.sort((a, b) =>
                (ElectronMultiMonitor.getMonitorOrderIndex(a.window) as number)
                - (ElectronMultiMonitor.getMonitorOrderIndex(b.window) as number)
            );
        }

        if (this.otherMonitors.length >= this.numberOfMonitors - 1) {
            this.markReady();
        }

        return this.mainWindow;
    }

    private markReady() {
        if (this._isReady) {
            return;
        }
        this._isReady = true;
        this._resolveReady(this);

        if (this._onReady) {
            const callback = this._onReady;
            queueMicrotask(() => callback(this));
        }
    }
}
