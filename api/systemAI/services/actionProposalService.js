import crypto from 'node:crypto';
import { useDataBase } from '../../app.js';
import sessionRepository from '../../repositories/sessionRepository.js';
import encryptionService from '../../services/encryptionService.js';
import SystemAIError from '../core/errors/SystemAIError.js';
import { buildCashReceiptInfo, buildSellInvoiceInfo } from '../tools/executors/documentBuilders.js';
import executeCreateCashReceipt from '../tools/executors/createCashReceipt.executor.js';
import executeCreateSellInvoice from '../tools/executors/createSellInvoice.executor.js';

/**
 * Acciones que la IA propone y el usuario confirma. Proponer solo valida y lee;
 * la escritura ocurre al confirmar, con los datos exactos que se mostraron.
 *
 * La propuesta no se guarda: viaja cifrada al navegador (AES-GCM, no se puede
 * alterar) y vuelve al confirmar. El request_id que lleva dentro impide que el
 * documento se cree dos veces.
 */

const PROPOSAL_MINUTES = 15;

const refuse = (message, statusCode, code) => new SystemAIError(message, { statusCode, code });

const rows = async (sql, params) => {
    const result = await useDataBase(sql, params, 1);
    return result[0] ? result[1] : [];
};

const money = value => new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value));

// La creación manual no exige permiso de rol; el chat solo lo niega si el rol
// declara services.sga.AI.documents.cashreceipt y no permite crear.
export const roleAllowsCashReceipt = roleConfig => {
    let config = roleConfig;
    if (typeof config === 'string') {
        try { config = JSON.parse(config); } catch { return false; }
    }
    const rule = config?.access?.services?.sga?.AI?.documents?.cashreceipt;
    return !rule || rule.overAll === true || rule.create === true;
};

// Nombres y consecutivos para que la persona confirme sabiendo qué va a crear.
const describeCashReceipt = async (info, companyId) => {
    const [[thirdParty], bills, methods, [cashBox]] = await Promise.all([
        rows(`SELECT COALESCE(NULLIF(trim(corporative_name), ''), NULLIF(trim(concat_ws(' ', names, "lastNames")), ''), 'Tercero ' || id) AS name
              FROM "Ecosystem".thirdparties WHERE company_id = $1 AND id = $2`, [companyId, info.thirdParty_id]),
        rows(`SELECT ar.id, d."ownSerial" AS serial, (ar.total - ar.paid_amount) AS pending
              FROM "Treasury".accounts_receivable ar
              LEFT JOIN "Ecosystem".documents d ON d.id = ar.document_id AND d.company_id = ar.company_id
              WHERE ar.company_id = $1 AND ar.id = ANY($2::bigint[])`, [companyId, info.payedBills.map(bill => bill.id)]),
        rows(`SELECT id, name FROM "Ecosystem".payment_methods WHERE company_id = $1`, [companyId]),
        rows(`SELECT name FROM "Treasury".cash_boxes WHERE company_id = $1 AND id = $2`, [companyId, info.cashBox_id ?? null])
    ]);
    const billById = new Map(bills.map(bill => [String(bill.id), bill]));
    const methodById = new Map(methods.map(method => [String(method.id), method.name]));

    return [
        { label: 'Cliente', value: thirdParty?.name || `Tercero ${info.thirdParty_id}` },
        ...info.payedBills.map(paid => {
            const bill = billById.get(String(paid.id));
            const reference = bill?.serial ? `documento #${bill.serial}` : `cartera ${paid.id}`;
            const balance = bill ? ` (saldo actual ${money(bill.pending)})` : '';
            return { label: `Abono a ${reference}`, value: `${money(paid.paid_value)}${balance}` };
        }),
        ...info.transactionDetails.filter(detail => detail.type === 'payment').map(detail => ({
            label: methodById.get(String(detail.paymentMethod_id)) || 'Medio de pago',
            value: money(detail.total)
        })),
        ...(cashBox?.name ? [{ label: 'Caja', value: cashBox.name }] : []),
        ...(info.description ? [{ label: 'Descripción', value: info.description }] : []),
        { label: 'Total', value: money(info.total) }
    ];
};

const describeSellInvoice = async (info, companyId, args) => {
    const [[thirdParty], products, methods, [cashBox], [store]] = await Promise.all([
        rows(`SELECT COALESCE(NULLIF(trim(corporative_name), ''), NULLIF(trim(concat_ws(' ', names, "lastNames")), ''), 'Tercero ' || id) AS name
              FROM "Ecosystem".thirdparties WHERE company_id = $1 AND id = $2`, [companyId, info.thirdParty_id]),
        rows(`SELECT id, name FROM "Inventory"."products&services" WHERE company_id = $1 AND id = ANY($2::bigint[])`,
            [companyId, args.items.map(item => item.product_id)]),
        rows(`SELECT id, name, for_wallet FROM "Ecosystem".payment_methods WHERE company_id = $1`, [companyId]),
        rows(`SELECT name FROM "Treasury".cash_boxes WHERE company_id = $1 AND id = $2`, [companyId, info.cashBox_id ?? null]),
        rows(`SELECT name FROM "Ecosystem".stores WHERE company_id = $1 AND id = $2`, [companyId, info.store_id])
    ]);
    const productById = new Map(products.map(product => [String(product.id), product.name]));
    const methodById = new Map(methods.map(method => [String(method.id), method]));

    return [
        { label: 'Cliente', value: thirdParty?.name || `Tercero ${info.thirdParty_id}` },
        ...(store?.name ? [{ label: 'Tienda', value: store.name }] : []),
        ...args.items.map(item => ({
            label: productById.get(String(item.product_id)) || `Producto ${item.product_id}`,
            value: `${money(item.units)} × ${money(item.unit_value)} = ${money(item.units * item.unit_value)}`
        })),
        { label: 'Subtotal sin impuestos', value: money(info.subTotal) },
        ...info.transactionDetails.filter(detail => detail.type === 'payment').map(detail => {
            const method = methodById.get(String(detail.paymentMethod_id));
            return { label: method?.name || 'Medio de pago', value: `${money(detail.total)}${method?.for_wallet ? ' (a crédito)' : ''}` };
        }),
        ...(cashBox?.name ? [{ label: 'Caja', value: cashBox.name }] : []),
        ...(info.description ? [{ label: 'Descripción', value: info.description }] : []),
        { label: 'Total', value: money(info.total) }
    ];
};

// Cada acción reutiliza el constructor y el ejecutor que ya usa el conector MCP.
const ACTIONS = Object.freeze({
    'cash-receipt': {
        title: 'Crear recibo de caja',
        noun: 'el recibo de caja',
        documentType: 'Cash Recipt',
        build: buildCashReceiptInfo,
        execute: executeCreateCashReceipt,
        describe: describeCashReceipt,
        allows: roleAllowsCashReceipt,
        summary: total => `Se registrará un abono por ${total}.`,
        existing: serial => `El recibo de caja #${serial} ya estaba creado.`
    },
    'sell-invoice': {
        title: 'Crear factura de venta POS',
        noun: 'la factura de venta',
        documentType: 'Sell Invoice',
        build: buildSellInvoiceInfo,
        execute: executeCreateSellInvoice,
        describe: describeSellInvoice,
        // El constructor ya exige services.sga.AI.documents.POSsellinvoice.
        allows: () => true,
        summary: total => `Se creará una factura POS por ${total}, sin emisión electrónica.`,
        existing: serial => `La factura de venta #${serial} ya estaba creada.`
    }
});

const assertAllowed = async (action, { userId, companyId }) => {
    const membership = await sessionRepository.findMembership(userId, companyId);
    if (!membership || !action.allows(membership.role_config)) {
        throw refuse('Tu rol no permite esta acción desde el asistente.', 403, 'ROLE_ACCESS_DENIED');
    }
};

const actionProposalService = {
    async propose({ type, args, context }) {
        const action = ACTIONS[type];
        await assertAllowed(action, context);
        // Pedir lo mismo dos veces en una respuesta da la misma propuesta, no dos documentos.
        const requestId = crypto.createHash('sha256')
            .update(`${context.requestId}:${type}:${JSON.stringify(args)}`).digest('hex').slice(0, 32);
        const fullArgs = { ...args, request_id: requestId };
        const { info } = await action.build({ args: fullArgs, context });
        const details = await action.describe(info, Number(context.companyId), fullArgs);
        const expiresAt = Date.now() + PROPOSAL_MINUTES * 60_000;

        return {
            id: requestId,
            title: action.title,
            noun: action.noun,
            description: `${action.summary(money(info.total))} No se crea nada hasta que lo permitas.`,
            risk: 'medium',
            details,
            expiresAt: new Date(expiresAt).toISOString(),
            token: encryptionService.encrypt({
                action: type,
                args: fullArgs,
                companyId: Number(context.companyId),
                userId: Number(context.userId),
                expiresAt
            })
        };
    },

    async confirm({ token, companyId, userId }) {
        let proposal;
        try {
            proposal = JSON.parse(encryptionService.decrypt(token));
        } catch {
            throw refuse('La solicitud no es válida. Pide la acción de nuevo.', 400, 'INVALID_ACTION_PROPOSAL');
        }
        const action = Object.hasOwn(ACTIONS, proposal.action) ? ACTIONS[proposal.action] : null;
        if (!action || proposal.companyId !== Number(companyId) || proposal.userId !== Number(userId)) {
            throw refuse('Esta solicitud no corresponde a tu sesión.', 403, 'ACTION_PROPOSAL_FORBIDDEN');
        }
        await assertAllowed(action, { userId, companyId });

        const { args } = proposal;
        // Un segundo "Permitir" devuelve el documento ya creado, sin volver a validar saldos.
        const [existing] = await rows(`SELECT id, "ownSerial" FROM "Ecosystem".documents
            WHERE company_id = $1 AND document_type = $2 AND treasury_request_key = $3`,
        [Number(companyId), action.documentType, args.request_id]);
        if (existing) {
            return { document_id: existing.id, own_serial: existing.ownSerial, replayed: true,
                message: action.existing(existing.ownSerial) };
        }
        if (Date.now() > proposal.expiresAt) {
            throw refuse('La solicitud venció. Pide la acción de nuevo.', 410, 'ACTION_PROPOSAL_EXPIRED');
        }

        // El ejecutor vuelve a validar saldos, turno abierto y accesos del rol.
        const result = await action.execute({ arguments: args, context: { companyId, userId } });
        console.info(JSON.stringify({ event: 'ai_action', action: proposal.action, companyId, userId, documentId: result.document_id }));
        return result;
    }
};

export default actionProposalService;
