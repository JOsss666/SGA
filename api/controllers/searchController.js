import searchInApp from '../services/searchService.js';
import { isSearchAmount } from '../services/searchQuery.js';

const searchController = {};

searchController.search = async (req, res) => {
    try {
        const { searchValue, company_id, user_id, category, page, match } = req.body;
        if ((match && !['text', 'amount'].includes(match)) || (match === 'amount' && !isSearchAmount(String(searchValue ?? '').trim()))) {
            return res.status(400).json({ ok: false, message: 'Tipo de búsqueda o importe inválido.' });
        }
        const results = await searchInApp(searchValue, {
            company_id: req.auth?.companyId ?? company_id,
            user_id: req.auth?.userId ?? user_id,
            category, page, match
        });
        res.status(200).json(results);
    } catch (error) {
        console.error('Error en searchController.search:', error);
        res.status(500).json({ ok: false, message: error.message || 'No fue posible completar la búsqueda.' });
    }
};

export default searchController;
