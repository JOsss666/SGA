import systemAIService from '../../services/systemAIService.js';
import ChatAiService from '../../services/ChatAiService.js';
import agentRegistry from '../../agents/AgentRegistry.js';
import SystemAIError from '../../core/errors/SystemAIError.js';
import crypto from 'node:crypto';
import { finalizeDocumentDraft, resumeDocumentDraft } from '../../services/documentDraftService.js';
import { DOCUMENT_STATUS } from '../../tools/documentDictionary/documentTemplates.js';
import { searchThirdPartyOptions } from '../../services/thirdPartyLookup.js';
import chatDocumentStorage, { CHAT_DOCUMENT_MIME, hasExpectedSignature } from '../../services/chatDocumentStorage.js';

const systemAIController = {};

systemAIController.health = (req, res) => {
    const health = systemAIService.health();
    return res.status(health.ready ? 200 : 503).json({ ok: health.ready, data: health });
};

systemAIController.getAgents = (req, res) => {
    return res.status(200).json({ ok: true, data: systemAIService.listAgents() });
};

systemAIController.getModels = (req, res) => {
    return res.status(200).json({ ok: true, data: systemAIService.listModels() });
};

systemAIController.runAgent = async (req, res, next) => {
    let record;
    try {
        if (req.systemAI.conversationId) record = await ChatAiService.start(req.systemAI);
        const result = await systemAIService.runAgent(req.systemAI);
        if (record) await ChatAiService.finish(record, 'completed', result);
        return res.status(200).json({ ok: true, data: result });
    } catch (error) {
        if (record) {
            try { await ChatAiService.finish(record, 'failed', {}, error.code || 'AI_REQUEST_FAILED'); }
            catch (saveError) { console.error('No fue posible guardar el estado del chat:', saveError.message); }
        }
        next(error);
    }
};

const STREAM_HEARTBEAT_MS = 15000;

const writeStreamEvent = (res, event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

systemAIController.streamAgent = async (req, res, next) => {
    let record;
    try {
        if (req.systemAI.conversationId) record = await ChatAiService.start(req.systemAI);
    } catch (error) {
        return next(error);
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Cuando el usuario pulsa Detener el navegador cierra la conexión; abortar
    // la llamada al proveedor evita seguir consumiendo tokens de una respuesta
    // que ya nadie va a leer.
    const abortController = new AbortController();
    const handleClose = () => abortController.abort();
    res.on('close', handleClose);

    // Una tool lenta puede dejar el stream sin tráfico el tiempo suficiente
    // para que un proxy lo corte. El comentario SSE mantiene la conexión viva
    // sin ensuciar los eventos que consume el cliente.
    const heartbeat = setInterval(() => {
        if (!res.writableEnded) res.write(': ping\n\n');
    }, STREAM_HEARTBEAT_MS);

    let partial = '';
    const emit = (event, data) => {
        if (!res.writableEnded) writeStreamEvent(res, event, data);
    };

    try {
        const result = await systemAIService.streamAgent(
            { ...req.systemAI, signal: abortController.signal },
            {
                onDelta: text => { partial += text; emit('delta', { text }); },
                onToolCall: ({ name, arguments: toolArguments }) => emit('tool', {
                    name,
                    arguments: toolArguments
                }),
                // Solo se anuncia el tamaño del resultado: las filas pueden ser
                // enormes y el modelo ya las recibió por su propio canal.
                onToolResult: ({ name, result: toolResult }) => emit('tool_result', {
                    name,
                    ok: true,
                    total_count: toolResult?.total_count ?? null,
                    returned_count: toolResult?.returned_count ?? null
                })
            }
        );
        if (record) await ChatAiService.finish(record, abortController.signal.aborted ? 'cancelled' : 'completed', result, null, partial);
        if (!res.writableEnded) {
            writeStreamEvent(res, 'done', { data: result });
            res.end();
        }
    } catch (error) {
        if (record) {
            try { await ChatAiService.finish(record, abortController.signal.aborted ? 'cancelled' : 'failed', {}, error.code || 'AI_STREAM_FAILED', partial); }
            catch (saveError) { console.error('No fue posible guardar el estado del chat:', saveError.message); }
        }
        if (!res.headersSent) return next(error);
        if (!res.writableEnded) {
            writeStreamEvent(res, 'error', {
                code: error.code || 'AI_STREAM_FAILED',
                message: error.message || 'No fue posible completar la respuesta.'
            });
            res.end();
        }
    } finally {
        clearInterval(heartbeat);
        res.off('close', handleClose);
    }
};

const prepareDocumentInput = (file, agentId) => {
    const agent = agentRegistry.get(agentId);
    const extension = file.originalname.split('.').pop()?.toLowerCase();
    const normalizedMimeType = CHAT_DOCUMENT_MIME[extension];

    if (!normalizedMimeType || !agent.supportedMimeTypes.includes(normalizedMimeType)) {
        throw new SystemAIError('El tipo de documento no está permitido.', {
            statusCode: 415,
            code: 'UNSUPPORTED_DOCUMENT_TYPE'
        });
    }
    if (!hasExpectedSignature(extension, file.buffer)) {
        throw new SystemAIError('El contenido del archivo no coincide con su extensión.', {
            statusCode: 415,
            code: 'INVALID_DOCUMENT_CONTENT'
        });
    }

    const prompt = [
        agentId === 'document-classifier'
            ? 'Identifica el tipo del documento adjunto y diligencia su borrador siguiendo tus instrucciones.'
            : 'Extrae toda la información del documento adjunto.',
        `Nombre del archivo: ${file.originalname}.`,
        `Tipo MIME: ${normalizedMimeType}.`
    ].join('\n');
    let input;

    if (normalizedMimeType === 'text/csv' || normalizedMimeType === 'text/markdown') {
        const documentText = file.buffer.toString('utf8');
        if (documentText.length > agent.documentProcessing.maxTextCharacters) {
            throw new SystemAIError('El documento de texto excede el tamaño procesable.', {
                statusCode: 413,
                code: 'DOCUMENT_TEXT_TOO_LARGE'
            });
        }
        input = `${prompt}\n\nCONTENIDO DEL DOCUMENTO:\n${documentText}`;
    } else if (normalizedMimeType === 'application/pdf') {
        input = [
            { type: 'text', text: prompt },
            {
                type: 'file',
                file: {
                    filename: file.originalname,
                    ...(file.remoteUrl
                        ? { file_url: file.remoteUrl }
                        : { file_data: `data:application/pdf;base64,${file.buffer.toString('base64')}` })
                }
            }
        ];
    } else {
        input = [
            { type: 'text', text: prompt },
            {
                type: 'image_url',
                image_url: {
                    url: file.remoteUrl || `data:${normalizedMimeType};base64,${file.buffer.toString('base64')}`
                }
            }
        ];
    }

    return { input, mimeType: normalizedMimeType };
};

systemAIController.prepareDocumentUpload = async (req, res, next) => {
    try {
        const data = await chatDocumentStorage.prepare(req.body || {}, req.auth);
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        next(error);
    }
};

systemAIController.readDocument = async (req, res, next) => {
    try {
        const file = req.file || (req.body?.ticket ? await chatDocumentStorage.resolve(req.body.ticket, req.auth) : null);
        if (!file) {
            throw new SystemAIError('Se requiere un documento.', {
                statusCode: 400,
                code: 'DOCUMENT_REQUIRED'
            });
        }

        const { input, mimeType: normalizedMimeType } = prepareDocumentInput(file, 'document-reader');

        const result = await systemAIService.runAgent({
            agentId: 'document-reader',
            input,
            context: {
                companyId: req.auth.companyId,
                userId: req.auth.userId,
                permissions: req.auth.permissions,
                requestId: crypto.randomUUID()
            }
        });

        return res.status(200).json({
            ok: true,
            data: {
                ...result,
                file: {
                    name: file.originalname,
                    mime_type: normalizedMimeType,
                    size_bytes: file.size
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

const classifyOneFile = async (file, auth) => {
    const base = { source_file: file.originalname };
    try {
        const { input } = prepareDocumentInput(file, 'document-classifier');
        const context = {
            companyId: auth.companyId,
            userId: auth.userId,
            permissions: auth.permissions,
            requestId: crypto.randomUUID()
        };
        const result = await systemAIService.runAgent({ agentId: 'document-classifier', input, context });
        const found = Array.isArray(result.output?.documents) ? result.output.documents : [];
        if (!found.length) {
            return { documents: [], error: { ...base, message: 'No se identificó ningún documento en el archivo.' } };
        }
        // El modelo a veces añade un "Unknown" duplicado junto al documento real.
        const meaningful = found.filter(draft => draft.documentType !== 'Unknown');
        const candidates = meaningful.length ? meaningful : found;
        const documents = await Promise.all(candidates.map(async (draft) => {
            const final = await finalizeDocumentDraft({
                documentType: draft.documentType,
                status: draft.status,
                data: draft.data,
                context
            });
            return {
                ...base,
                documentType: draft.documentType,
                status: final.status,
                data: final.data,
                validated: final.validated === true,
                notes: [...(draft.notes || []), ...(final.hints || []), ...final.errors],
                ...(final.questions?.length ? {
                    questions: final.questions,
                    // Para continuar con la respuesta del usuario sin repetir la lectura.
                    resume: { draft: final.data, agent_status: draft.status, agent_notes: draft.notes || [] }
                } : {})
            };
        }));
        return { documents };
    } catch (error) {
        // Los fallos del proceso (no del documento) se informan por chat, no como JSON.
        const message = error instanceof SystemAIError
            ? error.message
            : 'Ocurrió un error inesperado al procesar el archivo.';
        if (!(error instanceof SystemAIError)) console.error('Error clasificando documento:', error);
        return { documents: [], error: { ...base, message } };
    }
};

// Lee los archivos uno por uno (un run del agente por archivo) y devuelve un
// arreglo plano [{documentType, status, data}, ...].
systemAIController.classifyDocuments = async (req, res, next) => {
    try {
        const tickets = req.body?.tickets;
        if (tickets !== undefined && (!Array.isArray(tickets) || tickets.length > 10 || req.files?.length)) {
            throw new SystemAIError('La lista de documentos no es válida.', { statusCode: 400, code: 'INVALID_DOCUMENT_UPLOAD' });
        }
        if (!(tickets?.length || req.files?.length)) {
            throw new SystemAIError('Se requiere al menos un documento.', { statusCode: 400, code: 'DOCUMENT_REQUIRED' });
        }
        const documents = [];
        const errors = [];
        const files = tickets ? [] : (req.files || []);
        if (tickets) {
            const resolved = await Promise.allSettled(tickets.map(ticket => chatDocumentStorage.resolve(ticket, req.auth)));
            resolved.forEach((result, index) => {
                if (result.status === 'fulfilled') files.push(result.value);
                else errors.push({
                    source_file: `Documento ${index + 1}`,
                    message: result.reason instanceof SystemAIError
                        ? result.reason.message
                        : 'No se pudo verificar el archivo subido.'
                });
            });
        }
        for (const file of files) {
            const outcome = await classifyOneFile(file, req.auth);
            documents.push(...outcome.documents);
            if (outcome.error) errors.push(outcome.error);
        }
        return res.status(200).json({ ok: true, data: { documents, errors } });
    } catch (error) {
        next(error);
    }
};

// Continúa un documento con las respuestas del usuario a las preguntas pendientes.
systemAIController.answerDocumentQuestions = async (req, res, next) => {
    try {
        const { documentType, resume, answers, source_file: sourceFile } = req.body || {};
        if (typeof documentType !== 'string' || !resume || typeof resume !== 'object'
            || !answers || typeof answers !== 'object' || Array.isArray(answers)) {
            throw new SystemAIError('Solicitud de respuesta inválida.', { statusCode: 400, code: 'INVALID_ANSWER_REQUEST' });
        }
        const final = await resumeDocumentDraft({
            documentType,
            resume,
            answers,
            context: { companyId: req.auth.companyId, userId: req.auth.userId }
        });
        const agentNotes = Array.isArray(resume.agent_notes) ? resume.agent_notes.filter(note => typeof note === 'string') : [];
        const document = {
            source_file: typeof sourceFile === 'string' ? sourceFile : undefined,
            documentType,
            status: final.status,
            data: final.data,
            validated: final.validated === true,
            notes: [...agentNotes, ...(final.hints || []), ...final.errors],
            ...(final.questions?.length ? {
                questions: final.questions,
                resume: { draft: final.data, agent_status: resume.agent_status, agent_notes: agentNotes }
            } : {})
        };
        return res.status(200).json({ ok: true, data: { document } });
    } catch (error) {
        next(error);
    }
};

systemAIController.searchDocumentThirdParties = async (req, res, next) => {
    try {
        if (typeof req.body?.query !== 'string' || req.body.query.trim().length < 2 || req.body.query.length > 200) {
            throw new SystemAIError('Escribe al menos dos caracteres para buscar terceros.', {
                statusCode: 400, code: 'INVALID_THIRD_PARTY_QUERY'
            });
        }
        const options = await searchThirdPartyOptions(req.auth.companyId, req.body.query);
        return res.status(200).json({ ok: true, data: { options } });
    } catch (error) {
        next(error);
    }
};

export default systemAIController;
