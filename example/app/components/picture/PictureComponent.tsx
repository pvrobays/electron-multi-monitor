import { observer } from "mobx-react";
import React from "react";
import { useAppStores } from "../../App";

export interface IPictureComponentProps {
    type: number;
}

export const PictureComponent: React.FC<IPictureComponentProps> = observer(({ type }) => {
    const { picturesStore } = useAppStores();
    const { selectedPictureId } = picturesStore;

    const closePicture = () => {
        picturesStore.setSelectedPictureId(null);
    };

    if (!selectedPictureId) {
        return <p>Select a picture</p>;
    }

    let typeExtra: string;
    switch (type) {
        case 2:
            typeExtra = "?grayscale";
            break;
        case 3:
            typeExtra = "?blur";
            break;
        case 4:
            typeExtra = "?grayscale&blur=2";
            break;
        case 5:
            typeExtra = "?grayscale&blur=5";
            break;
        case 1:
        default:
            typeExtra = "";
            break;
    }

    return <div className="picture-viewport">
        <h1 className="picture-title">Picture: { selectedPictureId }</h1>
        <h1 className="picture-close" onClick={ closePicture }>X</h1>
        <img src={ `https://picsum.photos/seed/${ selectedPictureId }/1280/1024${ typeExtra }` } alt={ selectedPictureId } className="pure-img"/>
        <p className="powered-by">Pictures are powered by <a href="https://picsum.photos/" target="another">Picsum Photos</a></p>
    </div>;
});
