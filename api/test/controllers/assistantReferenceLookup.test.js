import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

// Ejecutar con node --experimental-test-module-mocks --test.
test('las consultas de la herramienta filtran en SQL por compañía y consecutivo', async () => {
    const queries = [];
    const noWrites = () => { throw new Error('No se permiten escrituras'); };
    mock.module('../../app.js', {
        exports: {
            useDataBase: async (sql, values) => {
                queries.push({ sql, values });
                return [true, [{ id: 12, ownSerial: 7898, __total_count: '1' }]];
            },
            withTransaction: noWrites,
            queryDataBase: noWrites,
            encrypt: value => value,
            isRelevanPrompt: () => false,
            actualDate: new Date('2026-12-18T00:00:00Z')
        }
    });
    try {
        const { default: processes } = await import('../../controllers/processController.js');
        const { default: documents } = await import('../../controllers/index.controller.js');
        const invoke = (controller, body) => new Promise((resolve, reject) => {
            const req = new EventEmitter();
            controller(req, {
                writeHead: status => { if (status !== 200) reject(new Error(`HTTP ${status}`)); },
                end: value => resolve(JSON.parse(value))
            });
            req.emit('data', JSON.stringify(body));
            req.emit('end');
        });
        await invoke(processes.getProcessInstances, {
            company_id: 7, ownSerial: 7898, process_code: 'OT', limint: 25,
            includeTotal: true, includeBusinessDates: true, start_date: '2026-12-01', end_date: '2026-12-18'
        });
        let { sql, values } = queries.at(-1);
        assert.match(sql, /process_instance\.company_id = \$1/);
        assert.match(sql, /process_instance\."ownSerial" = \$2/);
        assert.match(sql, /lower\("Process"\.processes\.code\) = lower\(\$3\)/);
        assert.match(sql, /COUNT\(\*\) OVER\(\)/);
        assert.match(sql, /LIMIT \$\d+/);
        assert.match(sql, /AT TIME ZONE 'UTC'/);
        assert.deepEqual(values, [7, 7898, 'OT', '2026-12-01', '2026-12-18', 25]);

        for (const controller of [processes.getDocuments, documents.getDocuments]) {
            await invoke(controller, {
                company_id: 7, ownSerial: 7898, limint: 10, includeTotal: true,
                status: 'active', filterStatus: true
            });
            ({ sql, values } = queries.at(-1));
            assert.match(sql, /documents\.company_id = \$1/);
            const serialMatch = sql.match(/documents\."ownSerial" = \$(\d+)/);
            assert.ok(serialMatch);
            assert.equal(values[Number(serialMatch[1]) - 1], 7898);
            assert.match(sql, /COUNT\(\*\) OVER\(\)/);
            assert.match(sql, /documents\.status::text = \$\d+::text/);
            assert.match(sql, /LIMIT \$\d+/);
            assert.equal(values[0], 7);
            assert.equal(values.at(-1), 10);
        }

        mock.module('../../repositories/sessionRepository.js', {
            exports: {
                default: {
                    findMembership: async (userId, companyId) => {
                        assert.equal(userId, 4);
                        assert.equal(companyId, 7);
                        return { role_config: { access: { sections: {
                            search: { overAll: true }, newDocument: { overAll: true }
                        }, modules: { process: { use: true } } } } };
                    }
                }
            }
        });
        const { default: search } = await import('../../services/searchService.js');
        for (const reference of ['OT#7898', 'OT7898', 'OT-7898']) {
            await search(reference, { company_id: 7, user_id: 4, category: 'processes' });
            ({ sql, values } = queries.at(-1));
            assert.match(sql, /pi\."ownSerial" = \$2 AND lower\(p\.code\) = lower\(\$3\)/);
            assert.deepEqual(values, [7, 7898, 'OT']);
        }
        await search('#7898', { company_id: 7, user_id: 4, category: 'documents' });
        ({ sql, values } = queries.at(-1));
        assert.match(sql, /d\."ownSerial" = \$2::bigint/);
        assert.deepEqual(values, [7, 7898]);
        await search('7898', { company_id: 7, user_id: 4, category: 'processes' });
        ({ sql, values } = queries.at(-1));
        assert.match(sql, /pi\."ownSerial" = \$2/);
        assert.deepEqual(values, [7, 7898]);
    } finally {
        mock.restoreAll();
    }
});
