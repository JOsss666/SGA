// Sin configurar no hay límite de solicitudes; un número positivo lo activa.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.SYSTEM_AI_REQUESTS_PER_MINUTE;
const { default: defaults } = await import('../../../systemAI/config/systemAIConfig.js');
const config = { ...defaults };
mock.module('../../../systemAI/config/systemAIConfig.js', { defaultExport: config });
const { systemAIRateLimit } = await import('../../../systemAI/middleware/systemAIRateLimit.js?limit');

const call = userId => {
    let error;
    systemAIRateLimit({ auth: { companyId: 1, userId } }, { setHeader() {} }, value => { error = value; });
    return error;
};

test('por defecto no rechaza ninguna solicitud', () => {
    assert.equal(defaults.requestsPerMinute, 0);
    for (let index = 0; index < 500; index += 1) assert.equal(call(1), undefined);
});

test('con un límite configurado responde 429 al superarlo', () => {
    config.requestsPerMinute = 2;
    assert.equal(call(2), undefined);
    assert.equal(call(2), undefined);
    assert.equal(call(2).statusCode, 429);
});
