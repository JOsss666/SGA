import test from 'node:test';
import assert from 'node:assert/strict';
import { fromResponses, hasRemotePdf, responsesBody, toResponsesInput } from '../../../systemAI/providers/openrouter/responseDocumentAdapter.js';
import OpenRouterProvider from '../../../systemAI/providers/openrouter/OpenRouterProvider.js';

const input = [
    { type: 'text', text: 'Lee el documento' },
    { type: 'file', file: { filename: 'test.pdf', file_url: 'https://signed.example/file' } }
];

test('convierte PDF, herramientas y respuestas a la API Responses', () => {
    assert.equal(hasRemotePdf(input), true);
    assert.equal(hasRemotePdf([{ type: 'file', file: { file_data: 'data:...' } }]), false);
    const response = fromResponses({ output: [
        { type: 'function_call', call_id: 'call-1', name: 'search', arguments: '{"q":"x"}' }
    ] });
    const messages = [
        { role: 'user', content: input }, response,
        { role: 'tool', tool_call_id: 'call-1', content: '{"items":[]}' }
    ];
    const converted = toResponsesInput(messages);
    assert.equal(converted[0].content[1].file_url, 'https://signed.example/file');
    assert.equal(converted[1].type, 'function_call');
    assert.deepEqual(converted[2], { type: 'function_call_output', call_id: 'call-1', output: '{"items":[]}' });
    const body = responsesBody({
        model: 'test/model', instructions: 'test', input, messages,
        tools: [{ type: 'function', function: { name: 'search', parameters: {} } }],
        outputSchema: { name: 'test', strict: false, schema: {} }, metadata: {}
    });
    assert.equal(body.tools[0].name, 'search');
    assert.equal(body.text.format.type, 'json_schema');
});

test('envía PDF firmado por Responses y conserva la salida estructurada', async () => {
    const originalFetch = globalThis.fetch;
    let requested;
    globalThis.fetch = async (url, options) => {
        requested = { url, body: JSON.parse(options.body) };
        return new Response(JSON.stringify({
            id: 'response-1', model: 'test/model',
            output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
        const provider = new OpenRouterProvider({ apiKey: 'test', baseUrl: 'https://example.test/v1', timeoutMs: 1000 });
        const result = await provider.generate({
            model: 'test/model', instructions: 'test', input,
            outputSchema: { name: 'test', strict: true, schema: {} }
        });
        assert.equal(requested.url, 'https://example.test/v1/responses');
        assert.equal(requested.body.input[0].content[1].type, 'input_file');
        assert.deepEqual(result.output, { ok: true });
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test('conserva las llamadas a herramientas en la siguiente solicitud', async () => {
    const originalFetch = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (_url, options) => {
        requests.push(JSON.parse(options.body));
        const output = requests.length === 1
            ? [{ type: 'function_call', call_id: 'call-1', name: 'search', arguments: '{"q":"x"}' }]
            : [{ type: 'message', content: [{ type: 'output_text', text: '{"found":true}' }] }];
        return new Response(JSON.stringify({ output }), { status: 200 });
    };
    try {
        const provider = new OpenRouterProvider({ apiKey: 'test', baseUrl: 'https://example.test/v1', timeoutMs: 1000 });
        const messages = [{ role: 'user', content: input }];
        const options = {
            model: 'test/model', instructions: 'test', input, messages,
            tools: [{ type: 'function', function: { name: 'search', parameters: {} } }],
            outputSchema: { name: 'test', strict: false, schema: {} }
        };
        const first = await provider.generate(options);
        messages.push(first.assistantMessage, { role: 'tool', tool_call_id: 'call-1', content: '{"found":true}' });
        const second = await provider.generate(options);
        assert.equal(requests[1].input[1].type, 'function_call');
        assert.equal(requests[1].input[2].type, 'function_call_output');
        assert.deepEqual(second.output, { found: true });
    } finally {
        globalThis.fetch = originalFetch;
    }
});
