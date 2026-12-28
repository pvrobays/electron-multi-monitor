import { configure } from "mobx";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { AppComponent } from "./AppComponent";
import { AppFactory } from "./AppFactory";

(async () => {
    const electronMultiMonitor = window.electronMultiMonitor;
    if (!electronMultiMonitor) {
        console.warn("We're not the Main window, so we won't execute any code to avoid errors.");
        return; // Only the main window should execute this code
    }

    // mobx configuration - mobx = simple state management library. https://github.com/mobxjs/mobx
    configure({
        enforceActions: "observed",
    });

    await electronMultiMonitor.ready;

    const appFactory = new AppFactory();
    const app = appFactory.create();

    window.app = app;

    const rootElement = document.getElementById("root") ?? document.body;
    createRoot(rootElement).render(<AppComponent app={ app }/>);
})().catch((err) => {
    console.error("Failed to initialize multi-monitor app:", err);
});
