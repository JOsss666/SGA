import crypto from 'node:crypto';
import { DOCUMENT_STATUS, getDocumentTemplate } from '../tools/documentDictionary/documentTemplates.js';

/**
 * Convierte el borrador que diligenció el agente (campos del formulario) en el
 * JSON final del formulario. Los campos del sistema (company_id, created_by,
 * request_id, doc_type…), los totales y los asientos contables los fija o
 * calcula SIEMPRE el servidor con los mismos builders que usa la creación por
 * MCP; el modelo nunca decide cuentas ni totales. Si el builder rechaza el
 * borrador, el documento queda en "needs_review" con el motivo.
 */

const orUndefined = value => (value === null || value === '' ? undefined : value);

const commonArgs = (draft) => ({
    third_party_id: orUndefined(draft.thirdParty_id),
    store_id: orUndefined(draft.store_id),
    cost_center_id: orUndefined(draft.costCenter_id),
    business_id: orUndefined(draft.bussines_id),
    concept_id: orUndefined(draft.concept_id),
    description: orUndefined(draft.description),
    payments: Array.isArray(draft.payments)
        ? draft.payments.map(payment => ({
            payment_method_id: payment?.payment_method_id,
            value: payment?.value,
            voucher: orUndefined(payment?.voucher)
        }))
        : draft.payments,
    cash_box_id: orUndefined(draft.cash_box_id),
    shift_id: orUndefined(draft.shift_id)
});

// Import perezoso: documentBuilders abre la conexión a la BD al cargarse.
const loadBuilders = () => import('../tools/executors/documentBuilders.js');

const builders = Object.freeze({
    SellInvoice: async (draft, requestId, context) => (await loadBuilders()).buildSellInvoiceInfo({
        context,
        args: {
            ...commonArgs(draft),
            request_id: requestId,
            items: Array.isArray(draft.items)
                ? draft.items.map(item => ({ product_id: item?.product_id, units: item?.units, unit_value: item?.unit_value }))
                : draft.items
        }
    }),
    PurchaseInvoice: async (draft, requestId, context) => (await loadBuilders()).buildPurchaseInvoiceInfo({
        context,
        args: {
            ...commonArgs(draft),
            payments: commonArgs({ payments: draft.paymentMethod ?? draft.payments }).payments,
            request_id: requestId,
            items: Array.isArray(draft.items)
                ? draft.items.map(item => ({ product_id: item?.product_id, units: item?.units, unit_value: item?.unit_value, description: orUndefined(item?.description) }))
                : draft.items
        }
    }),
    CashReceipt: async (draft, requestId, context) => (await loadBuilders()).buildCashReceiptInfo({
        context,
        args: {
            ...commonArgs(draft),
            request_id: requestId,
            bills: Array.isArray(draft.payedBills)
                ? draft.payedBills.map(bill => ({ receivable_id: bill?.receivable_id, paid_value: bill?.paid_value }))
                : draft.payedBills
        }
    })
});

// validated = el builder aceptó el borrador: `data` es el JSON final del formulario.
const outcome = (status, data, errors = [], validated = false, hints = [], questions = []) => ({ status, data, errors, validated, hints, questions });

export const finalizeDocumentDraft = async ({ documentType, status, data, context }) => {
    const template = getDocumentTemplate(documentType);
    if (!template?.implemented) return outcome(DOCUMENT_STATUS.UNSUPPORTED, null);

    const requested = status === DOCUMENT_STATUS.READY ? DOCUMENT_STATUS.READY : DOCUMENT_STATUS.NEEDS_REVIEW;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return outcome(DOCUMENT_STATUS.NEEDS_REVIEW, null, ['El agente no entregó un borrador diligenciable.']);
    }

    let draft = data;
    let hints = [];
    let questions = [];
    let blockers = [];
    try {
        ({ draft, hints, questions, blockers } = await (await loadBuilders()).completeDraftDefaults({
            documentType,
            draft: data,
            context: { companyId: context.companyId, userId: context.userId }
        }));
    } catch {
        return outcome(DOCUMENT_STATUS.NEEDS_REVIEW, draft, [
            'No fue posible consultar las opciones del documento. Inténtalo nuevamente.'
        ]);
    }

    if (blockers?.length) {
        return outcome(DOCUMENT_STATUS.NEEDS_REVIEW, draft, blockers, false, hints, questions);
    }

    // Hay decisiones que solo el usuario puede tomar: se le preguntan antes de validar.
    if (questions.length) {
        return outcome(DOCUMENT_STATUS.NEEDS_REVIEW, draft, [], false, hints, questions);
    }

    try {
        const { info } = await builders[documentType](
            draft,
            crypto.randomUUID(),
            { companyId: context.companyId, userId: context.userId }
        );
        return outcome(requested, info, [], true, hints);
    } catch (error) {
        return outcome(DOCUMENT_STATUS.NEEDS_REVIEW, draft, [error?.message || 'No fue posible validar el documento.'], false, hints);
    }
};

// Reanuda un documento con las respuestas del usuario (sin volver a llamar al modelo).
export const resumeDocumentDraft = async ({ documentType, resume, answers, context }) => {
    const { applyDraftAnswers } = await loadBuilders();
    const draft = applyDraftAnswers(resume?.draft ?? {}, answers);
    return finalizeDocumentDraft({
        documentType,
        status: resume?.agent_status,
        data: draft,
        context
    });
};
