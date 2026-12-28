interface Window {
    electronMultiMonitor?: IElectronMultiMonitor;
    app?: unknown;
}

interface IElectronMultiMonitor {
    readonly mainWindow: Window;
    readonly otherMonitors: IOtherMonitor[];
    readonly numberOfMonitors: number;
    readonly isReady: boolean;
    readonly ready: Promise<IElectronMultiMonitor>;
    onReady?: (electronMultiMonitor: IElectronMultiMonitor) => void;
}

interface IOtherMonitor {
    readonly htmlRoot: HTMLElement;
    readonly window: Window;
}
