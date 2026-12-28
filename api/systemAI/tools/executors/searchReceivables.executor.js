import { useDataBase } from '../../../app.js';

const executeSearchReceivables = async ({ arguments: args, context }) => {
    const result = await useDataBase(`
        SELECT r.id, r.document_id, d."ownSerial", d.document_type, r.total, r.paid_amount,
               (r.total - r.paid_amount) AS pending
        FROM "Treasury".accounts_receivable r
        LEFT JOIN "Ecosystem".documents d ON d.id = r.document_id AND d.company_id = r.company_id
        WHERE r.company_id = $1 AND r."thirdParty_id" = $2 AND r.total > r.paid_amount
        ORDER BY r.id
        LIMIT 50
    `, [Number(context.companyId), Number(args.third_party_id)], 1);
    const records = result[0] ? result[1] : [];
    return { infoType: 'receivables', returned_count: records.length, records };
};

export default executeSearchReceivables;
