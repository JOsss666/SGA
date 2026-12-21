import { lookupThirdParties } from '../../services/thirdPartyLookup.js';

const executeFindThirdParty = async ({ arguments: args = {}, context }) => {
    if (!args.identification_number && !args.name && !args.email) {
        return { infoType: 'third_party_match', match_type: 'none', candidates: [], message: 'Envía al menos identificación, nombre o correo.' };
    }
    const match = await lookupThirdParties({ companyId: context.companyId, query: args });
    return { infoType: 'third_party_match', ...match };
};

export default executeFindThirdParty;
