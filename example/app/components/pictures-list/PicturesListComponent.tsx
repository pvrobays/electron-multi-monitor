import { observer } from "mobx-react";
import React from "react";
import { useAppStores } from "../../App";
import { PicturesListPictureComponent } from "./PicturesListPictureComponent";

export const PicturesListComponent: React.FC = observer(() => {
    const { picturesStore } = useAppStores();
    const { pictureIds } = picturesStore;

    return <div className="pure-g">
        {
            pictureIds.map(pictureId => <PicturesListPictureComponent key={ pictureId } pictureId={ pictureId }/>)
        }
    </div>;
});
