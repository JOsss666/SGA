// El buscador filtra por nombre solo entre las conversaciones del usuario de la sesión.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const queries = [];
mock.module('../../../app.js', {
    namedExports: {
        withTransaction: async work => work({
            query: async (sql, values) => {
                queries.push({ sql, values });
                return sql.includes('pg_attribute')
                    ? { rows: [{ has_pinned: true, has_deleted: true }] }
                    : { rows: [] };
            }
        })
    }
});
const { default: ChatAiService } = await import('../../../systemAI/services/ChatAiService.js');
const auth = { companyId: 7, userId: 3 };

test('el nombre viaja como parámetro y se mantiene el filtro por compañía y usuario', async () => {
    queries.length = 0;
    await ChatAiService.list(auth, 'archived', "  Cámara' OR 1=1 --  ");
    const { sql, values } = queries.at(-1);
    assert.deepEqual(values, [7, 3, 'archived', "Cámara' OR 1=1 --"]);
    assert.ok(!sql.includes('OR 1=1'));
    assert.match(sql, /c\.company_id = \$1 AND c\.user_id = \$2/);
    assert.match(sql, /c\.deleted_at IS NULL/);
});

test('sin texto la lista queda como antes', async () => {
    queries.length = 0;
    await ChatAiService.list(auth);
    assert.deepEqual(queries.at(-1).values, [7, 3, 'active']);
    assert.ok(!queries.at(-1).sql.includes('strpos'));
});

test('rechaza un texto de búsqueda que no sea una cadena corta', async () => {
    await assert.rejects(ChatAiService.list(auth, 'active', ['a', 'b']), /búsqueda/);
    await assert.rejects(ChatAiService.list(auth, 'active', 'x'.repeat(201)), /búsqueda/);
});
