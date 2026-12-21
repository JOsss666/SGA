import { resolveAgentSkills } from '../../../systemAI/skills/skillRegistry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildPlannerInput, formatPlanGuidance, normalizePlan, planSchema, TASK_TOOLS
} from '../../../systemAI/agents/orchestration/promptPlanner.js';
import generalAssistantAgent from '../../../systemAI/agents/definitions/generalAssistant.agent.js';
import { routePrompt } from '../../../systemAI/services/autoRoutingService.js';

const output = {
    agent_id: 'document-classifier',
    complexity: 'compound',
    objective: 'Registrar la factura y revisar la cartera',
    available: ['factura.pdf'],
    missing: [],
    deliverable: 'Borrador y saldo',
    tasks: [
        { title: 'Clasificar la factura', tools: [], depends_on: [] },
        { title: 'Consultar la cartera', tools: ['get-accountability', 'otra'], depends_on: [1, 2, 9] }
    ],
    clarification: null
};
const context = { companyId: 1, userId: 2, requestId: 'request-1' };

test('solo envía al clasificador cuando hay archivos', () => {
    assert.equal(normalizePlan(output, { hasFiles: true }).agent_id, 'document-classifier');
    assert.equal(normalizePlan(output).agent_id, 'general-assistant');
});

test('limita los pasos y trata como simple un plan de un solo paso', () => {
    const many = normalizePlan({ ...output, tasks: Array.from({ length: 20 }, (_, index) => ({ title: `Paso ${index}` })) });
    assert.equal(many.tasks.length, 6);
    assert.equal(normalizePlan({ ...output, tasks: [{ title: 'Uno' }] }).complexity, 'simple');
});

test('cada paso solo conserva tools conocidas y dependencias anteriores', () => {
    assert.deepEqual(normalizePlan(output).tasks[1], {
        title: 'Consultar la cartera', tools: ['get-accountability'], depends_on: [1]
    });
    const available = [...generalAssistantAgent.tools, ...resolveAgentSkills(generalAssistantAgent.skills).flatMap(skill => skill.tools)];
    assert.ok(Object.keys(TASK_TOOLS).every(id => available.includes(id)));
});

test('un pedido simple y completo no recibe guía; uno compuesto o incompleto sí', () => {
    assert.equal(formatPlanGuidance(normalizePlan({ ...output, complexity: 'simple', tasks: [{ title: 'Uno' }] })), '');
    assert.match(formatPlanGuidance(normalizePlan(output)), /2\. Consultar la cartera/);
    assert.match(
        formatPlanGuidance(normalizePlan({ ...output, complexity: 'simple', clarification: '¿De qué cliente?' })),
        /¿De qué cliente\?/
    );
});

test('el texto para el planificador incluye conversación reciente y archivos', () => {
    const text = buildPlannerInput({
        input: 'Regístrala',
        history: [{ role: 'user', content: 'Tengo una factura' }],
        files: ['factura.pdf']
    });
    assert.match(text, /Usuario: Tengo una factura/);
    assert.match(text, /ARCHIVOS ADJUNTOS: factura\.pdf/);
});

test('el esquema estricto exige todas sus propiedades', () => {
    assert.deepEqual(planSchema.schema.required, Object.keys(planSchema.schema.properties));
});

test('enruta con el plan del proveedor y conserva su consumo', async () => {
    const provider = { generate: async () => ({ output, usage: { total_tokens: 10, cost: 0.001 }, model: 'test/model' }) };
    const { plan, usage } = await routePrompt({ input: 'Regístrala', files: ['a.pdf'], context, provider });
    assert.equal(plan.agent_id, 'document-classifier');
    assert.equal(usage.total_tokens, 10);
});

test('si el planificador falla responde el asistente general', async () => {
    const provider = { generate: async () => { throw new Error('sin conexión'); } };
    const { plan } = await routePrompt({ input: 'Hola', context, provider });
    assert.equal(plan.agent_id, 'general-assistant');
    assert.equal(plan.fallback, true);
    assert.equal(formatPlanGuidance(plan), '');
});

test('solo retoma el plan pendiente si el mensaje responde la pregunta', async () => {
    const run = async answers => {
        const schemas = [];
        const provider = { generate: async request => {
            schemas.push(request.outputSchema.name);
            const reply = request.outputSchema.name === 'sga_pending_reply';
            return { output: reply ? { topic: 't', answers } : output, usage: { total_tokens: 1 } };
        } };
        const { plan, usage } = await routePrompt({ input: 'Alfa', pending: { question: '¿Cuál?' }, context, provider });
        return { schemas, plan, usage };
    };
    const yes = await run(true);
    assert.deepEqual(yes.schemas, ['sga_pending_reply']);
    assert.equal(yes.plan.resumes_pending, true);
    const no = await run(false);
    assert.deepEqual(no.schemas, ['sga_pending_reply', 'sga_prompt_plan']);
    assert.equal(no.plan.resumes_pending, false);
    assert.equal(no.usage.total_tokens, 2);
});
