import { useEffect, useState } from "react";
import { useAlert, useAppInfo, useNotifications } from "../../../../context/context";
import { ButtonMenu } from "../../components/ButtonMenu";
import "./DocumentPreview.css";
import { ShareDocuments } from "./ShareDocument";
import { ChatSpace } from "../ChatSpace";
import { DocumentRender } from "./documents render/DocumentRender";
import { formatDate, postInfo } from "../../../../utils/functions";
import { PreviewLinkedDocument } from "./documents render/PreviewLinkedDocuments";
import { ActionsPannel } from "../../components/actionsPannel";
import { FormNewClientOrder } from "../forms/FormNewClientOrder";
import { FormNewFacturationOrder } from "../../components/FormNewFacturationOrder";
import { FormNewPurchaseOrder } from "../forms/FormNewPurchaseOrder";
import { FormNewInvoice } from "../forms/FormNewInvoice";
import { FormNewCashRecipt } from "../forms/FormNewCashRecipt";

const DOCUMENT_ACTIONS = {
    activate: {
        confirm:
            "¿Activar este documento? Sus transacciones en borrador pasarán a contabilizadas.",
        success: "Documento activado",
        failure: "No se pudo activar el documento",
    },
    cancel: {
        confirm:
            "¿Cancelar este documento? Sus transacciones contables también quedarán canceladas.",
        success: "Documento cancelado",
        failure: "No se pudo cancelar el documento",
    },
};

export function DocumentPreview({ data }) {
    const { popInAlert } = useAlert();
    const { addNotification } = useNotifications();
    const { appInfo, userInfo } = useAppInfo();

    const [openTools, setOpenTools] = useState(false);
    const [activeTool, setActiveTool] = useState("Share");
    const [info] = useState(data ?? {});
    const [docStatus, setDocStatus] = useState(null);
    const [statusLoading, setStatusLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [previewVersion, setPreviewVersion] = useState(0);

    const documentId = info.doc_id ?? info.id;
    const documentType =
        info.doc_type ?? info.document_type ?? info.docType;

    const messages = [
        {
            user_name: "Ana Torres",
            text: "Hola! Ya revisé la factura, se ve todo correcto por ahora.",
            user_id: 0,
            timestamp: "9:32",
        },
        {
            user_name: "Ana Torres",
            kind: "voice",
            voice: { duration: "00:35" },
            user_id: 0,
            timestamp: "9:32",
        },
        {
            text: "Aquí está el enlace para la reunión de revisión, revísala por favor",
            user_id: 1,
            timestamp: "9:33",
        },
        {
            kind: "link",
            link: {
                title: "Revisión de factura",
                subtitle: "meet.google.com/factura-review",
            },
            reaction: "👍",
            user_id: 1,
            timestamp: "9:33",
        },
    ];

    const handleToolChange = (tool) => {
        if (openTools && activeTool === tool) {
            setOpenTools(false);
        } else {
            setOpenTools(true);
        }

        setActiveTool(tool);
    };

    useEffect(() => {
        if (!documentId || !appInfo?.company_id) {
            setStatusLoading(false);
            return undefined;
        }

        let active = true;
        setStatusLoading(true);

        postInfo("/getDocuments", {
            company_id: appInfo.company_id,
            id: documentId,
        })
            .then((res) => {
                if (active) {
                    setDocStatus(res?.[0] ? res[1]?.[0]?.status ?? null : null);
                }
            })
            .catch(() => {
                if (active) setDocStatus(null);
            })
            .finally(() => {
                if (active) setStatusLoading(false);
            });

        return () => {
            active = false;
        };
    }, [documentId, appInfo?.company_id]);

    const runDocumentAction = async (kind) => {
        const actionInfo = DOCUMENT_ACTIONS[kind];

        if (busy || !documentId || !actionInfo) return;
        if (!window.confirm(actionInfo.confirm)) return;

        setBusy(true);

        try {
            const res = await postInfo(`/documents/${kind}`, {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                doc_id: documentId,
            });

            if (res?.current_status) {
                setDocStatus(res.current_status);
            }

            addNotification({
                type: "aproved",
                title: actionInfo.success,
                description:
                    `${documentType} # ${info.ownSerial}` +
                    (res?.changed === false ? ": ya estaba en ese estado." : ".") +
                    (res?.ledgerRefreshPending
                        ? " Los saldos contables se actualizarán en breve."
                        : ""),
            });
        } catch (error) {
            addNotification({
                type: "error",
                title: actionInfo.failure,
                description: error?.message ?? "Intenta nuevamente.",
            });
        } finally {
            setBusy(false);
        }
    };

    const openClientOrderEditor = () => {
        if (!documentId || documentType !== "Client Order") return;

        popInAlert(
            <FormNewClientOrder
                params={{ doc_id: documentId }}
                editMode
                reloadFun={() => {
                    setPreviewVersion((version) => version + 1);
                }}
            />
        );
    };
    const openFacturationOrderEditor = () => {
        if (!documentId || documentType !== "Facturation Order") return;

        popInAlert(
            <FormNewFacturationOrder
                params={{ doc_id: documentId }}
                editMode
                reloadFun={() => {
                    setPreviewVersion((version) => version + 1);
                }}
            />
        );
    };

    const openPurchaseOrderEditor = () => {
        if (!documentId || documentType !== "Purchase Order") return;

        popInAlert(
            <FormNewPurchaseOrder
                params={{ doc_id: documentId }}
                editMode
                reloadFun={() => {
                    setPreviewVersion((version) => version + 1);
                }}
            />
        );
    };

    const openCashReceiptEditor = () => {
        if (!documentId || documentType !== "Cash Recipt") return;

        popInAlert(
            <FormNewCashRecipt
                InfoParams={{ doc_id: documentId }}
                editMode
                reloadFun={() => setPreviewVersion((version) => version + 1)}
            />
        );
    };

    const openSellInvoiceEditor = () => {
        if (!documentId || !["Sell Invoice", "Institutional Sell Invoice"].includes(documentType)) return;

        popInAlert(
            <FormNewInvoice
                InfoParams={{ doc_id: documentId }}
                editMode
                reloadFun={() => {
                    setPreviewVersion((version) => version + 1);
                }}
            />
        );
    };

    const actionsLocked = busy || statusLoading || !documentId;

    return (
        <div className="DocumentPreview">
            <header>
                <div className="docInfo">
                    <i className="fa-solid fa-file-code" />
                    <strong>{`${documentType} # ${info.ownSerial ?? documentId}`}</strong>
                    <span>{formatDate(info.created_at)}</span>
                </div>

                <div className="MenuPreviewOptions">
                    <ButtonMenu
                        title="Documentos asociados"
                        noRotate
                        onClick={() => handleToolChange("linkedDocs")}
                    >
                        <i className="fa-regular fa-folder-open" />
                    </ButtonMenu>

                    <ButtonMenu
                        title="Acciones"
                        noRotate
                        onClick={() => handleToolChange("actionsPannel")}
                    >
                        <i className="bi bi-hand-index-thumb" />
                    </ButtonMenu>

                    <ButtonMenu title="Guardar">
                        <i className="fa-solid fa-floppy-disk" />
                    </ButtonMenu>

                    <ButtonMenu title="Descargar" noRotate>
                        <i className="fa-solid fa-download" />
                    </ButtonMenu>

                    <ButtonMenu title="Imprimir">
                        <i className="fa-solid fa-print" />
                    </ButtonMenu>

                    <ButtonMenu
                        noRotate
                        onClick={() => handleToolChange("Share")}
                        title="Compartir"
                    >
                        <i className="fa-solid fa-share-nodes" />
                    </ButtonMenu>

                    <ButtonMenu
                        noRotate
                        onClick={() => handleToolChange("Comments")}
                        title="Comentarios"
                    >
                        <i className="fa-regular fa-comments" />
                    </ButtonMenu>

                    <ButtonMenu
                        title="Reportar"
                        onClick={() => handleToolChange("Report")}
                    >
                        <i className="fa-regular fa-flag" />
                    </ButtonMenu>

                    <ButtonMenu noRotate title="Fijar en favoritos">
                        <i className="fa-regular fa-bookmark" />
                    </ButtonMenu>
                </div>

                {openTools && (
                    <div className="ToolsContainer">
                        {activeTool === "linkedDocs" && (
                            <PreviewLinkedDocument id={documentId} />
                        )}

                        {activeTool === "actionsPannel" && (
                            <ActionsPannel
                                actions={[
                                    {
                                        title: "Acciones",
                                        actions: [
                                            {
                                                icon: <i className="bi bi-x-circle" />,
                                                name: "Cancelar",
                                                action: () =>
                                                    runDocumentAction("cancel"),
                                                disabled:
                                                    actionsLocked ||
                                                    docStatus === "cancelled",
                                            },
                                            {
                                                icon: <i className="bi bi-check-circle" />,
                                                name: "Activar",
                                                action: () =>
                                                    runDocumentAction("activate"),
                                                disabled:
                                                    actionsLocked ||
                                                    docStatus === "active",
                                            },
                                            {
                                                icon: <i className="bi bi-pen" />,
                                                name: "Editar",
                                                action:
                                                    documentType === "Client Order"
                                                        ? openClientOrderEditor
                                                        : documentType === "Facturation Order"
                                                            ? openFacturationOrderEditor
                                                            : documentType === "Purchase Order"
                                                                ? openPurchaseOrderEditor
                                                                : documentType === "Cash Recipt"
                                                                    ? openCashReceiptEditor
                                                                    : openSellInvoiceEditor,
                                                disabled:
                                                    busy ||
                                                    !documentId ||
                                                    ![
                                                        "Client Order",
                                                        "Facturation Order",
                                                        "Purchase Order",
                                                        "Sell Invoice",
                                                        "Institutional Sell Invoice",
                                                        "Cash Recipt",
                                                    ].includes(String(documentType ?? "").trim()) ||
                                                    (documentType === "Purchase Order" && docStatus !== "draft"),

                                            },
                                        ],
                                    },
                                    {
                                        title: "Proceso",
                                        actions: [
                                            {
                                                icon: <i className="bi bi-x-circle" />,
                                                name: "Cancelar proceso",
                                                disabled: true,
                                            },
                                            {
                                                icon: <i className="bi bi-arrow-up" />,
                                                name: "Avanzar proceso",
                                                disabled: true,
                                            },
                                            {
                                                icon: <i className="bi bi-arrow-down" />,
                                                name: "Retroceder proceso",
                                                disabled: true,
                                            },
                                            {
                                                icon: <i className="bi bi-pen" />,
                                                name: "Editar proceso",
                                                disabled: true,
                                            },
                                        ],
                                    },
                                ]}
                            />
                        )}

                        {activeTool === "Share" && (
                            <ShareDocuments info={info} />
                        )}

                        {activeTool === "Comments" && (
                            <ChatSpace
                                messages={messages}
                                chatInfo={{
                                    name: "Comentarios Documento",
                                    chatImg: "",
                                    otherOptions: false,
                                }}
                                icon={<i className="fa-regular fa-comments" />}
                            />
                        )}
                    </div>
                )}
            </header>

            <div className="spaceDoc">
                <DocumentRender
                    key={previewVersion}
                    id={documentId}
                    docType={documentType}
                />
            </div>
        </div>
    );
}