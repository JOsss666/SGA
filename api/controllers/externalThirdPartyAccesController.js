import { useDataBase } from '../app.js';
import { createNexoOtpReportHandler } from './custom-controllers/nexoOtpReportController.js';
import externalThirdPartyAccesService from '../services/externalThirdPartyAccesService.js';
import utilsController from './utilsController.js';
import sessionRepository from '../repositories/sessionRepository.js';
import { createSupplierDelegationService } from '../services/supplierDelegationService.js';
import { recordExternalAudit } from '../services/externalAccessUserService.js';

const externalAccesThirdPartyController = {};
externalAccesThirdPartyController.getOtpProductionReport = createNexoOtpReportHandler({
    useDataBase,
    resolveSupplierAccess: info => externalThirdPartyAccesService.getUserInfo(info)
});

// Servicio de delegación reutilizado para el acceso externo. El tercero del portal
// se autentica por company_key + access_key (no por cookie de sesión) y la delegación
// actúa con la identidad/rol del "responsable" interno del acceso, tal como documenta
// getUserInfo (el tercero no tiene rol propio).
const delegationService = createSupplierDelegationService({
    withTransaction: utilsController.withTransaction,
    registerDocument: utilsController.registerDocument,
    linkDocumentInstances: utilsController.linkDocumentInstances,
});

const resolveExternalDelegationAuth = async (info) => {
    const access = await externalThirdPartyAccesService.getUserInfo(info);
    if (!access) return null;
    const companyId = Number(access.company_id);
    const userId = Number(access.responsable);
    // El rol debe salir de la MISMA fuente que la auth interna (requireCompanyAccess):
    // user_company_memberships.role_id, no users_config.role. Así la delegación desde
    // el portal externo autoriza igual que cuando la hace el usuario interno.
    const membership = await sessionRepository.findMembership(userId, companyId);
    return {
        companyId,
        userId,
        roleId: membership?.role_id != null ? Number(membership.role_id) : null,
    };
};

// Deja constancia de qué persona delegó. La delegación ya está guardada, así que un
// fallo aquí solo se informa en el log.
const auditDelegation = async (info, action, entityId) => {
    await utilsController.withTransaction(client => recordExternalAudit(
        (sql, params) => client.query(sql, params).then(result => result.rows),
        { companyKey: info.company_key, key: info.access_key || info.user_key, action,
            entityType: action === 'delegation.register' ? 'process_instance' : 'document', entityId }
    )).catch(error => console.error('No se registró la auditoría externa:', error.message));
};

const handleExternalDelegation = (operation, audit) => async (req, res) => {
    try {
        const info = await readBody(req);
        const auth = await resolveExternalDelegationAuth(info);
        if (!auth) {
            res.status(401).json({ ok: false, error: 'Acceso externo no válido.' });
            return;
        }
        const result = await operation(info, auth);
        if (audit) await auditDelegation(info, audit.action, audit.entityId(info));
        res.json(result);
    } catch (error) {
        const status = error.statusCode || (error.code === '23505' ? 409 : 500);
        if (status >= 500) console.error('Error de delegación externa:', error);
        res.status(status).json({
            ok: false,
            error: status < 500 ? error.message : 'No se pudo completar la delegación. Intenta nuevamente.',
        });
    }
};

const sendResponse = (res, statusCode, status, data = null, message = '') => {
    res.status(statusCode).json({ status, data, message });
};

const readBody = (req) => new Promise((resolve, reject) => {
    if (req.body !== undefined) {
        resolve(req.body);
        return;
    }

    let data = '';

    req.on('data', (chunk) => {
        data += chunk;
    });
    req.on('end', () => {
        try {
            resolve(data ? JSON.parse(data) : {});
        } catch {
            const error = new Error('El cuerpo de la solicitud debe ser JSON válido.');
            error.statusCode = 400;
            reject(error);
        }
    });
    req.on('error', reject);
});

const handleExternalAccess = (req, res, serviceMethod, successMessage) => {
    readBody(req)
        .then((info) => serviceMethod(info))
        .then((data) => {
            if (!data) {
                sendResponse(res, 401, 'ERROR', null, 'Credenciales o acceso externo no válidos.');
                return;
            }

            sendResponse(res, 200, 'OK', data, successMessage);
        })
        .catch((error) => {
            console.error('Error en acceso externo:', error);
            sendResponse(res, error.statusCode || 500, 'ERROR', null, error.message || 'No fue posible procesar el acceso externo.');
        });
};

externalAccesThirdPartyController.logIn = (req, res) => {
    handleExternalAccess(req, res, externalThirdPartyAccesService.logIn, 'Inicio de sesión externo correcto.');
};

externalAccesThirdPartyController.getCompanyInfo = (req, res) => {
    handleExternalAccess(req, res, externalThirdPartyAccesService.getCompanyInfo, 'Información de compañía obtenida correctamente.');
};

externalAccesThirdPartyController.getUserInfo = (req, res) => {
    handleExternalAccess(req, res, externalThirdPartyAccesService.getUserInfo, 'Información de tercero obtenida correctamente.');
};

externalAccesThirdPartyController.logOut = (req, res) => {
    sendResponse(res, 200, 'OK', null, 'Sesión externa cerrada correctamente.');
};

externalAccesThirdPartyController.getParamsDocs = (req, res) => {
    readBody(req)
        .then(info => externalThirdPartyAccesService.getParamsDocs(info))
        .then(rows => {
            if (rows === null) {
                sendResponse(res, 401, 'ERROR', null, 'Acceso externo no válido o vencido.');
                return;
            }
            // Mantener el contrato de lista usado por los consumidores existentes.
            res.status(200).json([true, rows]);
        })
        .catch(error => {
            console.error('Error en getParamsDocs:', error.message);
            sendResponse(res, error.statusCode || 500, 'ERROR', null, error.message);
        });
};

externalAccesThirdPartyController.getParamDocTemplate = (req, res) => {
    readBody(req)
        .then(info => externalThirdPartyAccesService.getParamDocTemplate(info))
        .then(template => {
            if (!template) {
                sendResponse(res, 404, 'ERROR', null, 'No se encontró la plantilla del documento solicitado.');
                return;
            }
            sendResponse(res, 200, 'OK', template, 'Plantilla del documento obtenida correctamente.');
        })
        .catch(error => {
            console.error('Error en getParamDocTemplate:', error.message);
            sendResponse(res, error.statusCode || 500, 'ERROR', null, error.message);
        });
};

externalAccesThirdPartyController.registerParamDoc = async (req, res) => {
    try {
        const result = await externalThirdPartyAccesService.registerParamDoc(await readBody(req));
        sendResponse(res, 201, 'OK', result, 'Documento y flujo personalizado registrados correctamente.');
    } catch (error) {
        const status = error.statusCode || 500;
        if (error.primaryDocument) {
            sendResponse(res, status, 'ERROR', error.primaryDocument,
                `El documento principal #${error.primaryDocument.doc_id} quedó guardado. No se creó la Client Order. ${status < 500 ? error.message : 'Falló el registro secundario.'}`);
            return;
        }
        sendResponse(res, status, 'ERROR', null, status < 500 ? error.message : 'No fue posible registrar el documento. La operación fue revertida.');
    }
};

// Administración de las personas del portal desde la aplicación interna. La compañía y
// el autor salen de la sesión, nunca del cuerpo de la solicitud.
const handleUserAdmin = (method) => async (req, res) => {
    try {
        const info = await readBody(req);
        const actor = { companyId: req.auth.companyId, actorId: req.auth.userId, roleId: req.auth.roleId };
        const users = externalThirdPartyAccesService.users;
        if (method !== 'list') await users.assertCanEdit(actor);
        const data = await users[method]({
            thirdPartyId: info.thirdParty_id,
            userId: info.external_user_id,
            fullName: info.full_name,
            mail: info.mail,
            password: info.pass,
            enabled: info.enabled,
            responsibleId: info.responsible_id,
            expiresOn: info.expires_on,
            ...actor,
        });
        sendResponse(res, 200, 'OK', data);
    } catch (error) {
        const status = error.statusCode || 500;
        if (status >= 500) console.error('Error administrando usuarios del portal:', error.message);
        sendResponse(res, status, 'ERROR', null, status < 500 ? error.message : 'No fue posible completar la operación.');
    }
};

externalAccesThirdPartyController.create = handleUserAdmin('createAccess');
externalAccesThirdPartyController.listUsers = handleUserAdmin('list');
externalAccesThirdPartyController.createUser = handleUserAdmin('create');
externalAccesThirdPartyController.setUserEnabled = handleUserAdmin('setEnabled');
externalAccesThirdPartyController.resetUserPassword = handleUserAdmin('resetPassword');
externalAccesThirdPartyController.deleteUser = handleUserAdmin('remove');

externalAccesThirdPartyController.delegationList = handleExternalDelegation(
    (info, auth) => delegationService.list(info.instance_id, auth, info.delegation_document_id)
);

externalAccesThirdPartyController.delegationRegister = handleExternalDelegation(
    (info, auth) => delegationService.register(info, auth),
    { action: 'delegation.register', entityId: info => info.instance_id }
);

externalAccesThirdPartyController.delegationUpdate = handleExternalDelegation(
    (info, auth) => delegationService.update(info, auth),
    { action: 'delegation.update', entityId: info => info.delegation_document_id }
);

export default externalAccesThirdPartyController;
