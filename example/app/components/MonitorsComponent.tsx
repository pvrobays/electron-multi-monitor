import * as React from "react";
import { createPortal } from "react-dom";
import { MonitorComponent } from "./MonitorComponent";

export class MonitorsComponent extends React.Component {

    constructor(props: Record<string, never>) {
        super(props);

        const electronMultiMonitor = window.electronMultiMonitor;
        if (!electronMultiMonitor) {
            return;
        }

        // Remove all child elements from the htmlRoot; React Portal doesn't remove those by default
        for (const otherMonitor of electronMultiMonitor.otherMonitors) {
            const { htmlRoot } = otherMonitor;
            while (htmlRoot.firstChild) {
                htmlRoot.removeChild(htmlRoot.firstChild);
            }
        }
    }

    render() {
        const electronMultiMonitor = window.electronMultiMonitor;
        if (!electronMultiMonitor) {
            return null;
        }

        const { otherMonitors, mainWindow, numberOfMonitors } = electronMultiMonitor;

        return <>
            <MonitorComponent rank={ 1 } currentWindow={ mainWindow } numberOfMonitors={ numberOfMonitors } key={ 0 }/>
            {
                otherMonitors.map((value, index) =>
                    createPortal(
                        <MonitorComponent rank={ index + 2 } numberOfMonitors={ numberOfMonitors } currentWindow={ value.window }/>,
                        value.htmlRoot,
                        `monitor-${ index + 2 }`
                    )
                )
            }
        </>;
    }
}
