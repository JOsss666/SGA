import { useDataBase } from '../../../app.js';
import { matchThirdParty } from '../../services/thirdPartyMatcher.js';

const MAX_THIRD_PARTIES = 5000;

const executeFindThirdParty = async ({ arguments: args = {}, context }) => {
    if (!args.identification_number && !args.name && !args.email) {
        return { infoType: 'third_party_match', match_type: 'none', candidates: [], message: 'Envía al menos identificación, nombre o correo.' };
    }
    const result = await useDataBase(`
        SELECT id, names, "lastNames", corporative_name, first_name, second_name, first_surname, second_surname,
               indentification_number, mail, type::text AS type
        FROM "Ecosystem".thirdparties
        WHERE company_id = $1
        ORDER BY id
        LIMIT ${MAX_THIRD_PARTIES}
    `, [Number(context.companyId)], 1);
    const rows = result[0] ? result[1] : [];
    return { infoType: 'third_party_match', ...matchThirdParty(rows, args) };
};

export default executeFindThirdParty;
