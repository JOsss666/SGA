import { useEffect, useState } from "react";
import { useNotifications, usePreview } from "../../../../context/context";
import { BoldTitle } from "../../components/BoldTitle";
import { ButtonMenu } from "../../components/ButtonMenu";
import './DocumentPreview.css'
import { ShareDocuments } from "./ShareDocument";
import { ChatSpace } from "../ChatSpace";
import { OpCard } from "../../components/OpCard";
import { DocumentCard } from "../../components/DocumentCard";

export function DocumentPreview({children}){
    const [openTools,setOpenTools] = useState(false);
    const [activeTool, setActiveTool] = useState('Share')
    const {addNotification} = useNotifications();
    const {previewInfo,setOpenPreview} = usePreview();

    let info = previewInfo;

    const messageTest = {
        user_name:'Nombre Usuario1',
        text:'Este es el contenido del mensaje',
        user_id:0
    }

    const messageTest2 = {
        user_name:'Nombre Usuario2',
        text:'Este es un mensaje própio ',
        user_id:1
    }

    const messages = [messageTest,messageTest2,messageTest,messageTest,messageTest2,messageTest];

    const handleToolChange = (tool)=>{
        if(openTools){
            if(activeTool == tool){
                setOpenTools(false)
            }
        }else{
            setOpenTools(true)
        }
        setActiveTool(tool);
    }

    useEffect(()=>{
        console.log(previewInfo)
    },[previewInfo])

    return(
        <div className="DocumentPreviewOverlay">
          <div className="DocumentPreview">
            <header>
                <button type="button" className="CloseDocPrev" aria-label="Cerrar vista previa" onClick={()=>{
                        setOpenPreview(false)
                    }}>
                    <i className="fa-solid fa-xmark" />
                </button>
                <div className="docInfo">
                    {info.type == 'Document' && (
                        <>
                            <i className="fa-solid fa-file-code "/>
                            <strong>{info.docType}#{info.id}</strong>
                        </>
                    )}
                </div>
                <div className="MenuPreviewOptions">
                    <ButtonMenu title={'Guardar'}><i className="fa-solid fa-floppy-disk"/></ButtonMenu>
                    <ButtonMenu title={'Descargar'}><i className="fa-solid fa-cloud-arrow-down"/></ButtonMenu>
                    <ButtonMenu title={'Imprimir'}><i className="fa-solid fa-print"/></ButtonMenu>
                    <ButtonMenu noRotate={true} onClick={()=>{handleToolChange('Share')}}  title={'Compartir'}><i className="fa-solid fa-share-nodes"/></ButtonMenu>
                    <ButtonMenu noRotate={true} onClick={()=>{handleToolChange('Comments')}} title={'Comentarios'}><i className="fa-regular fa-comments"/></ButtonMenu>
                    <ButtonMenu title={'Reportar'} onClick={()=>{handleToolChange('Report')}} ><i className="fa-regular fa-flag"/></ButtonMenu>
                    <ButtonMenu noRotate={true} title={'Fijar En Favoritos'}><i className="fa-regular fa-bookmark"/></ButtonMenu>
                </div>
                {openTools && (
                    <div className="ToolsContainer">
                        {activeTool == 'Share' && (
                            <ShareDocuments info={info}/>
                        )}{activeTool == 'Comments' && (
                            <ChatSpace messages={messages} chatInfo={{
                                name:`Comentarios Documento`,
                                chatImg:'',
                                otherOptions:false
                            }} icon={<i className="fa-regular fa-comments"/>} />
                        )}
                    </div>
                )}
            </header>
            <div className="spaceDoc">
                {info.type == 'Document' && (
                    <>
                        {info.docType == 'OP' && (
                            <OpCard data={info} />
                        )}
                        {info.docType != 'OP' && (
                            <DocumentCard data={info}/>
                        )}
                    </>
                )}
            </div>
          </div>
        </div>
    )
}
