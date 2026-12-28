import { EventEmitter } from "events";
import path from "path";

const ipcListeners = new Map<string, (...args: any[]) => void>();
let nextWebContentsId = 1;

class MockBrowserWindow extends EventEmitter {
    public webContents: EventEmitter & {
        id: number;
        getURL: jest.Mock;
        setWindowOpenHandler: jest.Mock;
        windowOpenHandler?: (details: any) => any;
    };
    public loadURL: jest.Mock;
    public destroy: jest.Mock;
    private _destroyed = false;
    public readonly options: any;

    constructor(options: any = {}) {
        super();
        this.options = options;
        const wc = new EventEmitter() as any;
        wc.id = nextWebContentsId++;
        wc.getURL = jest.fn(() => "file:///app/index.html");
        wc.setWindowOpenHandler = jest.fn((handler: any) => {
            wc.windowOpenHandler = handler;
        });
        this.webContents = wc;
        this.loadURL = jest.fn(async () => {});
        this.destroy = jest.fn(() => {
            this._destroyed = true;
            this.emit("closed");
        });
    }

    isDestroyed(): boolean {
        return this._destroyed;
    }
}

jest.mock("electron", () => ({
    BrowserWindow: MockBrowserWindow,
    ipcMain: {
        on: jest.fn((channel: string, listener: (...args: any[]) => void) => {
            ipcListeners.set(channel, listener);
        })
    }
}));

import { ElectronMultiMonitor } from "./browser/ElectronMultiMonitor";
import { IPC_GET_NUMBER_OF_OTHERS_TO_OPEN } from "./ipc/channels";
import { MainMonitor } from "./monitor/MainMonitor";
import { MonitorFactory } from "./monitor/MonitorFactory";
import { MultiMonitor } from "./MultiMonitor";

describe("ElectronMultiMonitor", () => {
    test("marks ready immediately when numberOfMonitors is 1", async () => {
        const mainWin = {} as Window;
        const emm = new ElectronMultiMonitor(mainWin, 1);

        expect(emm.isReady).toBe(true);
        await expect(emm.ready).resolves.toBe(emm);

        const callback = jest.fn();
        emm.onReady = callback;
        await Promise.resolve();
        expect(callback).toHaveBeenCalledWith(emm);
    });

    test("waits for all other monitors to register before marking ready", async () => {
        const mainWin = {} as Window;
        const emm = new ElectronMultiMonitor(mainWin, 3);
        const onReady = jest.fn();
        emm.onReady = onReady;

        expect(emm.isReady).toBe(false);

        const otherBody1 = { id: "body-1" } as unknown as HTMLElement;
        const otherWin1 = { document: { body: otherBody1 } } as unknown as Window;
        expect(emm.registerOtherMonitor(otherWin1)).toBe(mainWin);
        expect(emm.isReady).toBe(false);
        expect(emm.otherMonitors).toHaveLength(1);
        expect(emm.otherMonitors[0].htmlRoot).toBe(otherBody1);

        const otherBody2 = { id: "body-2" } as unknown as HTMLElement;
        const otherWin2 = { document: { body: otherBody2 } } as unknown as Window;
        expect(emm.registerOtherMonitor(otherWin2)).toBe(mainWin);
        expect(emm.isReady).toBe(true);
        expect(emm.otherMonitors).toHaveLength(2);

        await expect(emm.ready).resolves.toBe(emm);
        expect(onReady).toHaveBeenCalledWith(emm);
    });

    test("deduplicates repeated registrations of the same window and orders by MM-other index", async () => {
        const mainWin = {} as Window;
        const emm = new ElectronMultiMonitor(mainWin, 3);

        const body0 = { id: "body-0" } as unknown as HTMLElement;
        const body1 = { id: "body-1" } as unknown as HTMLElement;
        const win0 = { name: "MM-other-0", document: { body: body0 } } as unknown as Window;
        const win1 = { name: "MM-other-1", document: { body: body1 } } as unknown as Window;

        // Register win1 first, then duplicate win1 — should not mark ready early
        emm.registerOtherMonitor(win1);
        emm.registerOtherMonitor(win1);
        expect(emm.otherMonitors).toHaveLength(1);
        expect(emm.isReady).toBe(false);

        // Register win0 second — should mark ready and sort [win0, win1]
        emm.registerOtherMonitor(win0);
        expect(emm.isReady).toBe(true);
        expect(emm.otherMonitors).toHaveLength(2);
        expect(emm.otherMonitors[0].window).toBe(win0);
        expect(emm.otherMonitors[1].window).toBe(win1);
        await expect(emm.ready).resolves.toBe(emm);
    });
});

describe("MonitorFactory", () => {
    test("creates main and other options compatible with modern Electron", () => {
        const factory = new MonitorFactory();
        const main = factory.createMain(2) as unknown as MockBrowserWindow & MainMonitor;
        const mainPrefs = main.options.webPreferences;

        expect(main.isMain).toBe(true);
        expect(main.numberOfOthersToOpen).toBe(2);
        expect(mainPrefs.contextIsolation).toBe(false);
        expect(mainPrefs.nodeIntegration).toBe(false);
        expect(mainPrefs.sandbox).toBe(false);
        expect(mainPrefs.preload).toBe(path.join(__dirname, "preload", "Main.js"));
        expect(mainPrefs).not.toHaveProperty("nativeWindowOpen");
        expect(mainPrefs).not.toHaveProperty("affinity");
        expect(mainPrefs).not.toHaveProperty("enableRemoteModule");

        const otherOptions = factory.createOtherOptions(0);
        expect(otherOptions.title).toBe("Multi Monitor #1");
        expect(otherOptions.webPreferences?.sandbox).toBe(false);
        expect(otherOptions.webPreferences?.contextIsolation).toBe(false);
        expect(otherOptions.webPreferences?.nodeIntegration).toBe(false);
        expect(otherOptions.webPreferences?.preload).toBe(path.join(__dirname, "preload", "Main.js"));
    });
});

describe("MultiMonitor", () => {
    test("rejects non-integer and < 1 numberOfMonitors", async () => {
        const mm = new MultiMonitor(new MonitorFactory());
        await expect(mm.openUrl("file:///index.html", 0)).rejects.toThrow("numberOfMonitors should be an integer and at least 1");
        await expect(mm.openUrl("file:///index.html", -2)).rejects.toThrow("numberOfMonitors should be an integer and at least 1");
        await expect(mm.openUrl("file:///index.html", 1.5)).rejects.toThrow("numberOfMonitors should be an integer and at least 1");
        await expect(mm.openUrl("file:///index.html", Number.NaN)).rejects.toThrow("numberOfMonitors should be an integer and at least 1");
    });

    test("opens main and other windows using setWindowOpenHandler and did-create-window", async () => {
        const factory = new MonitorFactory();
        let createdMain!: MockBrowserWindow & MainMonitor;
        const spyCreateMain = jest.spyOn(factory, "createMain").mockImplementation((n) => {
            createdMain = new MainMonitor(n, { webPreferences: {} }) as unknown as MockBrowserWindow & MainMonitor;
            createdMain.loadURL.mockImplementation(async () => {
                // Simulate window.open from preload triggering setWindowOpenHandler & did-create-window
                const response = createdMain.webContents.windowOpenHandler!({
                    url: "file:///app/index.html",
                    frameName: "MM-other-0"
                });
                expect(response.action).toBe("allow");
                expect(response.overrideBrowserWindowOptions?.title).toBe("Multi Monitor #1");

                const childWindow = new MockBrowserWindow(response.overrideBrowserWindowOptions);
                createdMain.webContents.emit("did-create-window", childWindow, {
                    url: "file:///app/index.html",
                    frameName: "MM-other-0"
                });
            });
            return createdMain;
        });

        const mm = new MultiMonitor(factory);
        await mm.openUrl("file:///app/index.html", 2);

        expect(spyCreateMain).toHaveBeenCalledWith(1);
        expect(mm.monitors).toHaveLength(2);

        // Verify IPC returns numberOfOthersToOpen for main and undefined for child
        const ipcHandler = ipcListeners.get(IPC_GET_NUMBER_OF_OTHERS_TO_OPEN);
        expect(ipcHandler).toBeDefined();

        const mainEvent: any = { sender: { id: createdMain.webContents.id } };
        ipcHandler!(mainEvent);
        expect(mainEvent.returnValue).toBe(1);

        const childWindow = mm.monitors[1] as unknown as MockBrowserWindow;
        const childEvent: any = { sender: { id: childWindow.webContents.id } };
        ipcHandler!(childEvent);
        expect(childEvent.returnValue).toBeUndefined();

        // Verify unrelated window.open frames are allowed with hardened webPreferences
        const unrelatedResponse = createdMain.webContents.windowOpenHandler!({
            url: "https://picsum.photos/",
            frameName: "another"
        });
        expect(unrelatedResponse).toEqual({
            action: "allow",
            overrideBrowserWindowOptions: {
                webPreferences: {
                    contextIsolation: true,
                    nodeIntegration: false,
                    sandbox: true
                }
            }
        });

        // Verify will-navigate on child forwards to main monitor after dom-ready and handles loadURL rejection
        const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        createdMain.loadURL.mockRejectedValueOnce(new Error("ERR_ABORTED"));
        childWindow.webContents.emit("dom-ready");
        const navEvent = { preventDefault: jest.fn() };
        childWindow.webContents.emit("will-navigate", navEvent, "https://example.com");
        expect(navEvent.preventDefault).toHaveBeenCalled();
        expect(createdMain.loadURL).toHaveBeenCalledWith("https://example.com");
        await Promise.resolve();
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();

        // Verify destroyAllMonitors cleans up cleanly even if one window is already destroyed
        childWindow.destroy();
        mm.destroyAllMonitors();
        expect(mm.monitors).toHaveLength(0);
        expect(createdMain.isDestroyed()).toBe(true);
    });

    test("re-opening via openUrl replaces previous monitors, cleans IPC registry, and ignores stale events", async () => {
        const factory = new MonitorFactory();
        const createdMains: Array<MockBrowserWindow & MainMonitor> = [];
        jest.spyOn(factory, "createMain").mockImplementation((n) => {
            const main = new MainMonitor(n, { webPreferences: {} }) as unknown as MockBrowserWindow & MainMonitor;
            createdMains.push(main);
            return main;
        });

        const mm = new MultiMonitor(factory);
        await mm.openUrl("file:///app/one.html", 1);
        const firstMain = createdMains[0];

        await mm.openUrl("file:///app/two.html", 1);
        const secondMain = createdMains[1];

        expect(firstMain.isDestroyed()).toBe(true);
        expect(secondMain.isDestroyed()).toBe(false);
        expect(mm.monitors).toEqual([secondMain]);

        const ipcHandler = ipcListeners.get(IPC_GET_NUMBER_OF_OTHERS_TO_OPEN)!;
        const firstEvent: any = { sender: { id: firstMain.webContents.id } };
        ipcHandler(firstEvent);
        expect(firstEvent.returnValue).toBeUndefined();

        const secondEvent: any = { sender: { id: secondMain.webContents.id } };
        ipcHandler(secondEvent);
        expect(secondEvent.returnValue).toBe(0);

        // Stale did-create-window from old main monitor should not mutate new session
        const staleChild = new MockBrowserWindow();
        firstMain.webContents.emit("did-create-window", staleChild, {
            url: "file:///app/one.html",
            frameName: "MM-other-0"
        });
        expect(mm.monitors).toEqual([secondMain]);
    });

    test("openUrl does not deadlock when an early child window closes before all children are created", async () => {
        const factory = new MonitorFactory();
        jest.spyOn(factory, "createMain").mockImplementation((n) => {
            const main = new MainMonitor(n, { webPreferences: {} }) as unknown as MockBrowserWindow & MainMonitor;
            main.loadURL.mockImplementation(async () => {
                const child0 = new MockBrowserWindow();
                main.webContents.emit("did-create-window", child0, {
                    url: "file:///app/index.html",
                    frameName: "MM-other-0"
                });
                // Close child0 before child1 is created
                child0.destroy();

                const child1 = new MockBrowserWindow();
                main.webContents.emit("did-create-window", child1, {
                    url: "file:///app/index.html",
                    frameName: "MM-other-1"
                });
            });
            return main;
        });

        const mm = new MultiMonitor(factory);
        await mm.openUrl("file:///app/index.html", 3);
        expect(mm.monitors).toHaveLength(2); // main + surviving child1
    });

    test("openUrl propagates loadURL failure without leaking pending checks", async () => {
        const factory = new MonitorFactory();
        jest.spyOn(factory, "createMain").mockImplementation((n) => {
            const main = new MainMonitor(n, { webPreferences: {} }) as unknown as MockBrowserWindow & MainMonitor;
            main.loadURL.mockRejectedValueOnce(new Error("ERR_FILE_NOT_FOUND"));
            return main;
        });

        const mm = new MultiMonitor(factory);
        await expect(mm.openUrl("file:///missing.html", 2)).rejects.toThrow("ERR_FILE_NOT_FOUND");
        expect((mm as any)._pendingOtherMonitorChecks).toHaveLength(0);
    });
});
