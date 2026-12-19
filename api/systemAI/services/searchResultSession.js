import { positiveSerial } from '../../services/searchQuery.js';

export const SEARCH_CATEGORIES = Object.freeze([
    'thirdParties', 'documents', 'electronicDocuments', 'transactions', 'accounts', 'processes'
]);

// Solo conserva referencias devueltas por search_sga durante esta ejecución.
export const createSearchResultSession = ({ companyId, userId }) => {
    const records = new Map();
    const key = (category, id) => `${category}:${id}`;
    return Object.freeze({
        remember(result) {
            for (const group of result?.results || []) {
                if (!SEARCH_CATEGORIES.includes(group.category) || !Array.isArray(group.records)) continue;
                for (const record of group.records) {
                    const id = positiveSerial(record?.id);
                    if (!id || records.size >= 1000) continue;
                    records.set(key(group.category, id), { id, document_type: record.document_type });
                }
            }
        },
        find(context, category, id) {
            if (String(context?.companyId) !== String(companyId) || String(context?.userId) !== String(userId)) return null;
            return records.get(key(category, positiveSerial(id))) || null;
        }
    });
};
