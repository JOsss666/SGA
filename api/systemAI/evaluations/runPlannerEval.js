// Mide el planificador contra casos conocidos. Consume el proveedor de IA real.
// Uso, desde la raíz del repositorio (ahí está el .env): node api/systemAI/evaluations/runPlannerEval.js
import { readFile } from 'node:fs/promises';
import { planPrompt } from '../agents/orchestration/promptPlanner.js';
import { getModelProvider } from '../providers/ModelProviderFactory.js';

const CONCURRENCY = 5;
const cases = JSON.parse(await readFile(new URL('./datasets/plannerCases.json', import.meta.url), 'utf8'));
const provider = getModelProvider();
const results = [];

for (let start = 0; start < cases.length; start += CONCURRENCY) {
    results.push(...await Promise.all(cases.slice(start, start + CONCURRENCY).map(async testCase => {
        const startedAt = Date.now();
        try {
            const { plan, usage } = await planPrompt({
                input: testCase.input,
                files: testCase.files,
                history: testCase.history,
                pending: testCase.pending,
                provider,
                context: { requestId: 'planner-eval' }
            });
            return { testCase, plan, cost: usage?.cost ?? 0, ms: Date.now() - startedAt };
        } catch (error) {
            return { testCase, error: error.code || error.message, cost: 0, ms: Date.now() - startedAt };
        }
    })));
}

const hits = field => {
    const scored = results.filter(result => result.testCase[field] !== undefined);
    return `${scored.filter(result => result.plan?.[field] === result.testCase[field]).length}/${scored.length}`;
};
for (const { testCase, plan, error } of results) {
    const wrong = error
        || (plan.agent_id !== testCase.agent_id && `agente ${plan.agent_id}`)
        || (testCase.complexity && plan.complexity !== testCase.complexity && `complejidad ${plan.complexity}`)
        || (testCase.resumes_pending !== undefined && plan.resumes_pending !== testCase.resumes_pending && `continúa: ${plan.resumes_pending}`)
        || (plan.clarification && `pregunta: ${plan.clarification}`);
    if (wrong) console.log(`- ${testCase.input} → ${wrong}`);
}
const times = results.map(result => result.ms).sort((a, b) => a - b);
console.log(`Agente: ${hits('agent_id')} · Complejidad: ${hits('complexity')} · Continuar plan: ${hits('resumes_pending')}`);
console.log(`Preguntó antes de avanzar: ${results.filter(result => result.plan?.clarification).length}/${results.length}`);
console.log(`Demora mediana: ${times[Math.floor(times.length / 2)]} ms · máxima: ${times.at(-1)} ms`);
console.log(`Costo total: USD ${results.reduce((total, result) => total + Number(result.cost), 0).toFixed(5)}`);
