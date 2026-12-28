import { observer } from "mobx-react";
import React from "react";
import { useAppStores } from "../../App";

export interface IPicturesListPictureComponentProps {
    pictureId: string;
}

export const PicturesListPictureComponent: React.FC<IPicturesListPictureComponentProps> = observer(({ pictureId }) => {
    const { picturesStore } = useAppStores();
    const { selectedPictureId } = picturesStore;

    const select = (id: string) => {
        console.log(`🎆 clicked on pictureId ${ id }`);
        picturesStore.setSelectedPictureId(id);
    };

    return <div
        className={ `pure-u-1-5 picture-container ${ selectedPictureId === pictureId ? "selected" : "" }` }
        onClick={ () => select(pictureId) }
    >
        <h3 className="picture-title">{ pictureId }</h3>
        <div className="pure-img picture-placeholder">
            <img src={ `https://picsum.photos/seed/${ pictureId }/300/300` } alt={ pictureId } className="pure-img"/>
        </div>
    </div>;
});
