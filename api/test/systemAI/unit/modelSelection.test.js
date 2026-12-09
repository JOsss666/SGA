import test from 'node:test';
import assert from 'node:assert/strict';
import systemAIConfig from '../../../systemAI/config/systemAIConfig.js';
import { validateAgentRunRequest } from '../../../systemAI/security/guardrails/validateSystemAIRequest.js';

const runValidation = body => new Promise(resolve => {
    const req = { body, auth: { companyId: 1, userId: 1, permissions: [] } };
    validateAgentRunRequest(req, {}, error => resolve({ error, req }));
});

test('acepta solo modelos de la allowlist', async () => {
    const ok = await runValidation({ agent_id: 'general-assistant', input: 'Hola', model: 'claude-haiku-5.5' });
    assert.equal(ok.error, undefined);
    assert.equal(ok.req.systemAI.model, 'claude-haiku-5.5');

    const bad = await runValidation({ agent_id: 'general-assistant', input: 'Hola', model: 'openai/gpt-6.2-astra-pro' });
    assert.equal(bad.error?.code, 'INVALID_AI_MODEL');
});

test('cada modelo expuesto tiene marca e identificador de OpenRouter', () => {
    for (const option of systemAIConfig.availableModels) {
        assert.match(option.model, /^[a-z0-9-]+\/[a-z0-9.-]+$/);
        assert.ok(['openai', 'anthropic', 'google', 'deepseek'].includes(option.brand));
    }
});
