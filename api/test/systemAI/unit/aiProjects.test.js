import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const queries = [];
let respond;
mock.module('../../../app.js', {
    namedExports: {
        queryDataBase: async () => { throw new Error('Acceso a datos inesperado en la prueba.'); },
        useDataBase: async () => { throw new Error('Acceso a datos inesperado en la prueba.'); },
        withTransaction: async work => work({
            query: async (sql, values) => {
                queries.push({ sql, values });
                return { rows: respond(sql, values) };
            }
        })
    }
});
const { default: projects } = await import('../../../systemAI/services/aiProjectService.js');
const { default: chats } = await import('../../../systemAI/services/ChatAiService.js');
const { formatProjectContext } = await import('../../../systemAI/services/projectContext.js');
const { buildPlannerInput } = await import('../../../systemAI/agents/orchestration/promptPlanner.js');
const { default: AgentRunner } = await import('../../../systemAI/agents/orchestration/AgentRunner.js');
const auth = { companyId: 7, userId: 3 };
const project = { id: 12, company_id: 7, user_id: 3, title: 'NEXO', objective: 'Revisar producción', context: 'Órdenes', instructions: 'Responder en español' };

beforeEach(() => { queries.length = 0; respond = () => []; });

test('crea proyectos personales con campos validados y parámetros', async () => {
    respond = sql => sql.includes('to_regclass') ? [{ projects: 'ai.projects' }] : [project];
    assert.deepEqual(await projects.create(auth, { title: ' NEXO ', objective: 'Revisar producción' }), project);
    assert.deepEqual(queries.at(-1).values, [7, 3, 'NEXO', 'Revisar producción', '', '']);
    await assert.rejects(projects.create(auth, { title: '' }), /obligatorio/);
    await assert.rejects(projects.create(auth, { title: 'A', context: 'x'.repeat(12001) }), /límite/);
});

test('no permite mover un chat a un proyecto ajeno', async () => {
    respond = sql => sql.includes('to_regclass') ? [{ projects: 'ai.projects' }]
        : sql.includes('FROM ai.conversations') ? [{ id: 20 }] : [];
    await assert.rejects(projects.moveConversation(auth, 20, 12), /Proyecto no encontrado/);
    assert.ok(queries.every(({ sql }) => !/\bUPDATE\s+ai\./i.test(sql)));
    assert.deepEqual(queries.at(-1).values, [12, 7, 3]);
    await assert.rejects(projects.moveConversation(auth, 20, true), /inválido/);
});

test('crea y mueve chats con el proyecto del propietario', async () => {
    respond = (sql, values) => sql.includes('to_regclass') ? [{ projects: 'ai.projects' }]
        : sql.includes('UPDATE ai.conversations') ? [{ id: 20, project_id: values[1] }]
        : sql.includes('FROM ai.conversations') ? [{ id: 20 }]
            : sql.includes('FROM ai.projects') ? [project] : [{ id: 20, project_id: 12 }];
    assert.equal((await projects.createConversation(auth, 'Prueba', 12)).project_id, 12);
    assert.deepEqual(queries.at(-1).values, [7, 3, 'Prueba', 12]);
    assert.equal((await projects.moveConversation(auth, 20, 12)).project_id, 12);
    assert.deepEqual(queries.at(-1).values, [20, 12, 7, 3]);
    assert.equal((await projects.moveConversation(auth, 20, null)).project_id, null);
    assert.deepEqual(queries.at(-1).values, [20, null, 7, 3]);
});

test('informa si falta la migración y mantiene disponibles los chats anteriores', async () => {
    respond = sql => sql.includes('to_regclass') ? [{ projects: null }]
        : sql.includes('FROM ai.conversations') ? [{ id: 20 }] : [];
    await assert.rejects(projects.list(auth), /migración/);
    assert.equal(await projects.forConversation(auth, 20), null);
});

test('recupera contexto solo de conversaciones y proyectos del propietario', async () => {
    respond = sql => sql.includes('FROM ai.conversations') ? [{ id: 20, project_id: 12 }] : [project];
    assert.deepEqual(await projects.forConversation(auth, 20), project);
    assert.deepEqual(queries.map(query => query.values), [[20, 7, 3], [12, 7, 3]]);
    respond = () => [];
    await assert.rejects(projects.forConversation(auth, 20), /Conversación no encontrada/);
});

test('filtra y pagina chats por proyecto sin interpolar identificadores', async () => {
    respond = sql => sql.includes('pg_attribute') ? [{ has_project: true }] : [];
    await chats.list(auth, 'active', '', { projectId: '12', offset: '100' });
    assert.deepEqual(queries.at(-1).values, [7, 3, 'active', '12', 100]);
    assert.match(queries.at(-1).sql, /c\.project_id = \$4/);
    assert.match(queries.at(-1).sql, /OFFSET \$5/);
    await chats.list(auth, 'active', '', { projectId: 'none' });
    assert.match(queries.at(-1).sql, /c\.project_id IS NULL/);
    await assert.rejects(chats.list(auth, 'active', '', { projectId: '1 OR 1=1' }), /inválido/);
});

test('el contexto llega al planificador y al turno del usuario con límites', () => {
    const context = formatProjectContext({ ...project, context: 'x'.repeat(13000) });
    assert.ok(!context.includes('x'.repeat(12001)));
    assert.match(buildPlannerInput({ input: 'Consulta', project }), /Revisar producción/);
    const messages = AgentRunner.prototype.buildMessages([], 'Consulta', project);
    assert.equal(messages[0].role, 'user');
    assert.match(messages[0].content, /Responder en español/);
    assert.match(messages[0].content, /Solicitud actual:\nConsulta/);
    assert.deepEqual(AgentRunner.prototype.buildMessages([], 'Consulta'), [{ role: 'user', content: 'Consulta' }]);
});
