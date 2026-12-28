interface Window {
    electronMultiMonitor?: IElectronMultiMonitor;
    mainWindow?: Window;
}

interface IElectronMultiMonitor {
    readonly mainWindow: Window;
    readonly otherMonitors: IOtherMonitor[];
    readonly numberOfMonitors: number;
    readonly isReady: boolean;
    readonly ready: Promise<IElectronMultiMonitor>;
    onReady?: (electronMultiMonitor: IElectronMultiMonitor) => void;

    registerOtherMonitor(window: Window): Window;
}

interface IOtherMonitor {
    readonly htmlRoot: HTMLElement;
    readonly window: Window;
}
