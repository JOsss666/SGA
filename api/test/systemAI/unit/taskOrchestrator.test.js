import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingQuestion, planStatus } from '../../../systemAI/services/taskPlanState.js';
import TaskOrchestrator, { parseTaskOutput } from '../../../systemAI/agents/orchestration/TaskOrchestrator.js';

const task = (title, depends_on = [], tools = []) => ({ title, tools, depends_on });
const context = { companyId: 1, userId: 2, requestId: 'request-1' };

const fakeRunner = outputs => {
    const calls = [];
    return {
        calls,
        async run(request) {
            calls.push(request);
            const output = outputs[calls.length - 1];
            if (output instanceof Error) throw output;
            return { output, usage: { total_tokens: 10, cost: 0.01 } };
        },
        async runStream(request) {
            calls.push(request);
            return { output: 'Respuesta final', usage: { total_tokens: 5, cost: 0.01 } };
        }
    };
};

const execute = async (tasks, outputs, options = {}, previous) => {
    const runner = fakeRunner(outputs);
    const events = [];
    const orchestrator = new TaskOrchestrator({ runner, searchResultSession: {}, ...options });
    const result = await orchestrator.runStream({
        plan: { tasks }, previous, agentId: 'general-assistant', input: 'Pedido', context,
        onTask: event => events.push(`${event.index}:${event.status}`)
    });
    return { result, runner, events };
};

test('ejecuta en orden, pasa solo los resultados necesarios y suma el consumo', async () => {
    const { result, runner, events } = await execute(
        [task('Ventas', [], ['get-facturation-sellInvoices']), task('Cartera'), task('Cruce', [1])],
        ['Ventas 100\nESTADO: COMPLETADA', 'Cartera 40\nESTADO: COMPLETADA', 'Cruce listo\nESTADO: COMPLETADA']
    );
    assert.deepEqual(events, ['0:running', '0:completed', '1:running', '1:completed', '2:running', '2:completed']);
    assert.deepEqual(runner.calls[0].toolIds, ['get-facturation-sellInvoices', 'search-sga', 'get-search-result', 'list-sga-queries', 'run-sga-query', 'get-item-movements', 'get-record-statistics']);
    assert.equal(runner.calls[1].toolIds, undefined);
    assert.match(runner.calls[2].input, /Ventas 100/);
    assert.doesNotMatch(runner.calls[2].input, /Cartera 40/);
    assert.deepEqual(runner.calls[3].toolIds, []);
    assert.equal(result.usage.total_tokens, 35);
    assert.equal(result.output, 'Respuesta final');
});

test('un fallo omite lo que dependía de él y deja seguir lo independiente', async () => {
    const { result, runner } = await execute(
        [task('Cliente'), task('Saldo', [1]), task('Procesos')],
        [new Error('sin conexión'), 'Sin atrasos\nESTADO: COMPLETADA']
    );
    assert.deepEqual(result.tasks.map(item => item.status), ['failed', 'skipped', 'completed']);
    assert.match(runner.calls.at(-1).input, /no completada/);
});

test('detiene las tareas nuevas al superar el costo máximo', async () => {
    const { result } = await execute(
        [task('Una'), task('Dos')], ['Hecha\nESTADO: COMPLETADA'], { costLimit: 0.005 }
    );
    assert.deepEqual(result.tasks.map(item => item.status), ['completed', 'skipped']);
});

test('una cancelación detiene todo el pedido', async () => {
    const aborted = Object.assign(new Error('cancelada'), { code: 'AI_REQUEST_ABORTED' });
    await assert.rejects(execute([task('Una')], [aborted]), /cancelada/);
});

test('interpreta el estado declarado por cada tarea', () => {
    assert.deepEqual(parseTaskOutput('Hay dos clientes\nESTADO: NECESITA_USUARIO: ¿Cuál de los dos?\n\nCC__(1) general'),
        { status: 'needs_user', result: 'Hay dos clientes', detail: '¿Cuál de los dos?' });
    assert.equal(parseTaskOutput('Sin marca').status, 'completed');
    assert.equal(parseTaskOutput('ESTADO: NO_COMPLETADA: sin permiso').status, 'failed');
});

test('al retomar no repite lo completado y sí lo que esperaba respuesta', async () => {
    const previous = [{ status: 'needs_user', result: '' }, { status: 'completed', result: 'Sin atrasos' }];
    const { runner } = await execute(
        [task('Cliente'), task('Procesos')], ['Alfa\nESTADO: COMPLETADA'], {}, previous
    );
    assert.equal(runner.calls.length, 2);
    assert.match(runner.calls[1].input, /Sin atrasos/);
});

test('el estado del plan sale de sus tareas', () => {
    const waiting = [{ status: 'needs_user', detail: '¿Cuál?' }, { status: 'completed' }];
    assert.equal(planStatus(waiting), 'waiting_user');
    assert.equal(pendingQuestion(waiting), '¿Cuál?');
    assert.equal(planStatus([{ status: 'completed' }]), 'completed');
    assert.equal(planStatus([{ status: 'failed' }]), 'incomplete');
});
