import SystemAIError from '../../core/errors/SystemAIError.js';

const executeProposal = type => async ({ arguments: args, context }) => {
    // Sin un canal que muestre la aprobación (MCP, ejecución sin stream) no se propone.
    if (typeof context.onActionProposal !== 'function') {
        throw new SystemAIError('Este canal no permite confirmar acciones.', { statusCode: 403, code: 'AI_ACTION_UNAVAILABLE' });
    }
    const { default: actionProposalService } = await import('../../services/actionProposalService.js');
    const proposal = await actionProposalService.propose({ type, args, context });
    context.onActionProposal(proposal);

    // El modelo recibe el resumen, nunca el token de confirmación.
    return {
        infoType: 'action_proposal',
        status: 'esperando_confirmacion_del_usuario',
        created: false,
        details: proposal.details,
        instruction: 'El documento NO se ha creado. Dile al usuario que revise la tarjeta y pulse Permitir.'
    };
};

export const executeProposeCashReceipt = executeProposal('cash-receipt');
export const executeProposeSellInvoice = executeProposal('sell-invoice');
