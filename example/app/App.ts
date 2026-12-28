import * as React from "react";
import { IPicturesStore } from "./stores/PicturesStore";

export interface IApp {
    stores: IAppStores;
}

export class App implements IApp {
    constructor(
        public readonly stores: IAppStores
    ) {}
}

export interface IAppStores {
    picturesStore: IPicturesStore;
}

export const AppStoresContext = React.createContext<IAppStores | null>(null);

export function useAppStores(): IAppStores {
    const stores = React.useContext(AppStoresContext);
    if (!stores) {
        throw new Error("useAppStores must be used within AppStoresContext.Provider");
    }
    return stores;
}
