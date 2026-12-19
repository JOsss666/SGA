// Reglas para pasar de los resultados de un plan a lo que se guarda y se retoma.

export const pendingQuestion = outcomes => outcomes
    .filter(outcome => outcome?.status === 'needs_user')
    .map(outcome => outcome.detail || outcome.result)
    .filter(Boolean)
    .join(' ')
    .slice(0, 600) || null;

export const planStatus = outcomes => {
    if (outcomes.some(outcome => outcome?.status === 'needs_user')) return 'waiting_user';
    return outcomes.every(outcome => outcome?.status === 'completed') ? 'completed' : 'incomplete';
};

export const resumeInput = ({ input, question }, reply) => [
    input,
    '',
    `Se le preguntó al usuario: ${question}`,
    `El usuario respondió: ${reply}`
].join('\n');
