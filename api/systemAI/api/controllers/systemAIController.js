import systemAIConfig from '../../config/systemAIConfig.js';
import actionProposalService from '../../services/actionProposalService.js';
import systemAIService from '../../services/systemAIService.js';
import ChatAiService from '../../services/ChatAiService.js';
import aiProjectService from '../../services/aiProjectService.js';
import agentRegistry from '../../agents/AgentRegistry.js';
import SystemAIError from '../../core/errors/SystemAIError.js';
import crypto from 'node:crypto';
import { mergeUsage } from '../../agents/orchestration/AgentRunner.js';
import { AUTO_AGENT_ID, formatPlanGuidance } from '../../agents/orchestration/promptPlanner.js';
import { routePrompt } from '../../services/autoRoutingService.js';
import { getCompanyClock } from '../../services/companyClock.js';
import taskPlanStore from '../../services/taskPlanStore.js';
import { pendingQuestion, planStatus, resumeInput } from '../../services/taskPlanState.js';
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

// Resuelve el agente del modo Automático. `request` conserva el texto original
// (es lo que se guarda); `execution` es lo que recibe el agente.
const resolveExecution = async (data, signal) => {
    const clock = await getCompanyClock(data.context.companyId);
    const project = data.conversationId
        ? await aiProjectService.forConversation(data.context, data.conversationId)
        : null;
    const context = { ...data.context, clock, project };
    if (data.agentId !== AUTO_AGENT_ID) {
        return { request: data, execution: { ...data, context }, routing: null };
    }

    // Si la conversación dejó una pregunta abierta, el planificador decide si
    // este mensaje la responde.
    const pending = data.conversationId
        ? await taskPlanStore.findPending(context, data.conversationId)
        : null;
    const routing = await routePrompt({
        input: data.input,
        history: data.history,
        pending: pending ? { objective: pending.plan.objective, question: pending.question } : null,
        context,
        signal
    });
    if (pending && routing.plan.resumes_pending) {
        const request = { ...data, agentId: pending.plan.agent_id };
        return {
            request,
            execution: { ...request, context },
            routing: { ...routing, plan: pending.plan },
            resume: pending
        };
    }
    // Sin archivos, el planificador solo puede elegir un agente conversacional.
    const request = { ...data, agentId: routing.plan.agent_id };
    const guidance = formatPlanGuidance(routing.plan);
    const input = guidance ? `${data.input}\n\n${guidance}` : data.input;
    return { request, execution: { ...request, context, input }, routing };
};

const withPlannerUsage = (result, routing) => (routing
    ? { ...result, usage: mergeUsage(result.usage, routing.usage), plan: routing.plan }
    : result);

// El plan de la última respuesta, para mostrar sus tareas al reabrir el chat.
systemAIController.conversationPlan = async (req, res, next) => {
    try {
        const conversationId = Number(req.params.id);
        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
            throw new SystemAIError('Identificador de conversación inválido.', { statusCode: 400, code: 'INVALID_CHAT_REQUEST' });
        }
        const saved = await taskPlanStore.findLatest(
            { companyId: req.auth.companyId, userId: req.auth.userId }, conversationId
        );
        const data = saved ? {
            agent_id: saved.plan.agent_id,
            plan: saved.plan,
            status: saved.status,
            statuses: saved.outcomes.map(outcome => outcome.status)
        } : null;
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        next(error);
    }
};

systemAIController.routeAgent = async (req, res, next) => {
    try {
        const { plan } = await routePrompt(req.systemAIRoute);
        return res.status(200).json({ ok: true, data: { agent_id: plan.agent_id, plan } });
    } catch (error) {
        next(error);
    }
};

systemAIController.runAgent = async (req, res, next) => {
    let record;
    try {
        const { request, execution, routing } = await resolveExecution(req.systemAI);
        if (request.conversationId) record = await ChatAiService.start(request);
        const result = withPlannerUsage(await systemAIService.runAgent(execution), routing);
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
    // Cuando el usuario pulsa Detener el navegador cierra la conexión; abortar
    // la llamada al proveedor evita seguir consumiendo tokens de una respuesta
    // que ya nadie va a leer. Se escucha desde antes de planificar.
    const abortController = new AbortController();
    const handleClose = () => abortController.abort();
    res.on('close', handleClose);

    let record;
    let execution;
    let routing;
    let resume;
    try {
        const resolved = await resolveExecution(req.systemAI, abortController.signal);
        ({ execution, routing, resume } = resolved);
        if (abortController.signal.aborted) return res.off('close', handleClose);
        if (resolved.request.conversationId) record = await ChatAiService.start(resolved.request);
    } catch (error) {
        res.off('close', handleClose);
        return next(error);
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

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

    // La tool que propone una acción la entrega al navegador por este canal.
    execution.context = { ...execution.context, onActionProposal: proposal => emit('approval', proposal) };
    let orchestrated = Boolean(routing)
        && systemAIService.shouldOrchestrate(routing.plan);
    const { conversationId, context } = execution;
    const resumed = Boolean(orchestrated && resume)
        && await taskPlanStore.claim(context, conversationId, resume.id);
    // Otra solicitud ya tomó el plan pendiente: este mensaje lo atiende el asistente.
    if (resume && !resumed) orchestrated = false;
    const taskRequest = resumed ? resumeInput(resume, req.systemAI.input) : req.systemAI.input;
    let planSaved = false;
    if (routing) emit('plan', { agent_id: routing.plan.agent_id, plan: routing.plan, orchestrated, resumed: Boolean(resumed) });

    try {
        // Se guarda antes de redactar: si la redacción falla, lo consultado no se pierde.
        const savePlan = async outcomes => {
            if (!conversationId) return;
            const saved = await taskPlanStore.save(context, conversationId, {
                planId: resumed ? resume.id : null,
                runId: record?.runId,
                status: planStatus(outcomes),
                input: taskRequest,
                question: pendingQuestion(outcomes),
                plan: routing.plan,
                outcomes
            });
            planSaved = saved != null;
        };
        // El orquestador recibe el texto original: el plan ya lo recorre él.
        const run = orchestrated
            ? handlers => systemAIService.streamPlan(
                {
                    ...execution,
                    input: taskRequest,
                    plan: routing.plan,
                    previous: resumed ? resume.outcomes : [],
                    signal: abortController.signal
                },
                { ...handlers, onTask: task => emit('task', task), onOutcomes: savePlan })
            : handlers => systemAIService.streamAgent({
                ...execution,
                purposeModel: systemAIService.isAction(routing?.plan) ? systemAIConfig.actionModel : null,
                signal: abortController.signal
            }, handlers);
        const result = withPlannerUsage(await run(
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
                    ok: !toolResult?.error,
                    total_count: toolResult?.total_count ?? null,
                    returned_count: toolResult?.returned_count ?? null
                })
            }
        ), routing);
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
        // Detenida o fallida: la pregunta sigue abierta para volver a responderla.
        if (resumed && !planSaved) await taskPlanStore.release(context, conversationId, resume.id);
        clearInterval(heartbeat);
        res.off('close', handleClose);
    }
};

systemAIController.confirmAction = async (req, res, next) => {
    try {
        const { token } = req.body || {};
        if (typeof token !== 'string' || !token || token.length > 100_000) {
            throw new SystemAIError('Falta la solicitud a confirmar.', { statusCode: 400, code: 'INVALID_ACTION_PROPOSAL' });
        }
        const data = await actionProposalService.confirm({ token, companyId: req.auth.companyId, userId: req.auth.userId });
        return res.status(200).json({ ok: true, data });
    } catch (error) {
        next(error);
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
