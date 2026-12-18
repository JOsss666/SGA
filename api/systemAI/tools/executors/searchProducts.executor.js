import { useDataBase } from '../../../app.js';

const escapeLike = text => text.replace(/[\\%_]/g, match => `\\${match}`);

const executeSearchProducts = async ({ arguments: args, context }) => {
    const term = String(args.query ?? '').trim();
    const pattern = `%${escapeLike(term)}%`;
    const result = await useDataBase(`
        SELECT id, code, name, type
        FROM "Inventory"."products&services"
        WHERE company_id = $1 AND status = 'active'
          AND (name ILIKE $2 OR code ILIKE $2)
        ORDER BY (lower(code) = lower($3)) DESC, (lower(name) = lower($3)) DESC, name
        LIMIT 10
    `, [Number(context.companyId), pattern, term], 1);
    const records = result[0] ? result[1] : [];
    return { infoType: 'products', returned_count: records.length, records };
};

export default executeSearchProducts;
