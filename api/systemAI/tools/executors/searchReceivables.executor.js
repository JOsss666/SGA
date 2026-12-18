import { useDataBase } from '../../../app.js';

const executeSearchReceivables = async ({ arguments: args, context }) => {
    const result = await useDataBase(`
        SELECT id, document_id, total, paid_amount, (total - paid_amount) AS pending
        FROM "Treasury".accounts_receivable
        WHERE company_id = $1 AND "thirdParty_id" = $2 AND total > paid_amount
        ORDER BY id
        LIMIT 50
    `, [Number(context.companyId), Number(args.third_party_id)], 1);
    const records = result[0] ? result[1] : [];
    return { infoType: 'receivables', returned_count: records.length, records };
};

export default executeSearchReceivables;
