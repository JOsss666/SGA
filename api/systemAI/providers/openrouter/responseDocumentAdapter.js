// La API Responses admite file_url. Se conserva el protocolo de herramientas
// que utiliza AgentRunner al convertir los mensajes de ida y vuelta.
export const hasRemotePdf = input => Array.isArray(input)
    && input.some(part => part.type === 'file' && typeof part.file?.file_url === 'string');

export function toResponsesInput(messages) {
    return messages.flatMap(message => {
        if (message.role === 'tool') {
            return [{ type: 'function_call_output', call_id: message.tool_call_id, output: message.content }];
        }
        if (message.responseItems) return message.responseItems;
        if (message.role === 'assistant' && message.tool_calls?.length) {
            return [
                ...(message.content ? [{ role: 'assistant', content: message.content }] : []),
                ...message.tool_calls.map(call => ({
                    type: 'function_call', call_id: call.id,
                    name: call.function.name, arguments: call.function.arguments
                }))
            ];
        }
        const content = Array.isArray(message.content) ? message.content.map(part => {
            if (part.type === 'text') return { type: 'input_text', text: part.text };
            if (part.type === 'file' && part.file?.file_url) {
                return { type: 'input_file', filename: part.file.filename, file_url: part.file.file_url };
            }
            if (part.type === 'image_url') return { type: 'input_image', image_url: part.image_url.url };
            throw new Error('Contenido de documento no compatible con Responses.');
        }) : message.content;
        return [{ role: message.role, content }];
    });
}

export function fromResponses(payload) {
    const items = Array.isArray(payload.output) ? payload.output : [];
    const text = items.filter(item => item.type === 'message')
        .flatMap(item => item.content || [])
        .filter(part => part.type === 'output_text')
        .map(part => part.text || '').join('');
    const calls = items.filter(item => item.type === 'function_call').map(item => ({
        id: item.call_id, type: 'function',
        function: { name: item.name, arguments: item.arguments }
    }));
    return {
        role: 'assistant', content: text || null,
        ...(calls.length ? { tool_calls: calls, responseItems: items } : {})
    };
}

export function responsesBody({ model, instructions, messages, input, tools, outputSchema, documentProcessing, maxOutputTokens, metadata }) {
    return {
        model, instructions,
        input: toResponsesInput(messages || [{ role: 'user', content: input }]),
        max_output_tokens: maxOutputTokens,
        ...(tools.length ? {
            tools: tools.map(tool => ({ type: 'function', ...tool.function })), tool_choice: 'auto'
        } : {}),
        ...(outputSchema ? {
            text: { format: { type: 'json_schema', ...outputSchema } },
            provider: { require_parameters: true }
        } : {}),
        plugins: [{ id: 'file-parser', pdf: { engine: documentProcessing?.pdfParserEngine || 'cloudflare-ai' } }],
        user: metadata.userId ? String(metadata.userId) : undefined
    };
}
