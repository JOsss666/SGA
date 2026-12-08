import crypto from 'node:crypto';
import { useDataBase } from '../../app.js';
import clientSecretService from '../../services/clientSecretService.js';
import IntegrationAuthError from '../../errors/IntegrationAuthError.js';
import { authenticateIntegration } from '../../middleware/integrationAuth.js';

// Llave MCP permanente: "sgamcp.<client_id>.<client_secret>".
// No vence: se invalida al rotar el secreto o al suspender/revocar el cliente,
// porque cada petición compara contra el secret_hash y el estado actuales.
export const MCP_KEY_PREFIX = 'sgamcp';
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 500;

// Evita un scrypt por petición: guarda qué secret_hash validó cada llave.
const verifiedKeys = new Map();

export const buildMcpKey = (clientId, secret) => `${MCP_KEY_PREFIX}.${clientId}.${secret}`;

const parseKey = (token) => {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== MCP_KEY_PREFIX || !parts[1] || !parts[2]) return null;
    return { clientId: parts[1].toLowerCase(), secret: parts[2] };
};

const invalidKey = () => new IntegrationAuthError('Llave MCP inválida o revocada.', {
    statusCode: 401,
    code: 'INVALID_MCP_KEY'
});

const findMcpClient = async (clientId) => {
    const result = await useDataBase(`
        SELECT id, company_id, service_user_id, client_id, secret_hash, scopes, status
        FROM "Integration".clients
        WHERE client_id = $1
          AND metadata->>'kind' = 'mcp'
        LIMIT 1;
    `, [clientId], 1);
    return result[0] ? result[1][0] : null;
};

const touchLastUsed = (clientId) => {
    useDataBase(`
        UPDATE "Integration".clients
        SET last_used_at = now()
        WHERE id = $1;
    `, [clientId], 2).catch(error =>
        console.error('No fue posible registrar el uso de la llave MCP:', error.message));
};

const remember = (fingerprint, secretHash) => {
    if (verifiedKeys.size >= CACHE_MAX) verifiedKeys.delete(verifiedKeys.keys().next().value);
    verifiedKeys.set(fingerprint, { secretHash, expiresAt: Date.now() + CACHE_TTL_MS });
};

export const resolveMcpKey = async (token) => {
    const parsed = parseKey(token);
    if (!parsed) throw invalidKey();

    const client = await findMcpClient(parsed.clientId);
    if (!client || client.status !== 'active') throw invalidKey();

    const fingerprint = crypto.createHash('sha256').update(token).digest('hex');
    const cached = verifiedKeys.get(fingerprint);
    const cacheHit = cached && cached.expiresAt > Date.now() && cached.secretHash === client.secret_hash;

    if (!cacheHit) {
        const valid = await clientSecretService.verify(parsed.secret, client.secret_hash);
        if (!valid) {
            verifiedKeys.delete(fingerprint);
            throw invalidKey();
        }
        remember(fingerprint, client.secret_hash);
        touchLastUsed(client.id);
    }

    return {
        integrationId: Number(client.id),
        clientId: client.client_id,
        companyId: Number(client.company_id),
        serviceUserId: client.service_user_id === null ? null : Number(client.service_user_id),
        scopes: client.scopes
    };
};

// Acepta la llave permanente y, por compatibilidad, los JWT temporales.
export const authenticateMcp = async (req, res, next) => {
    const match = typeof req.headers.authorization === 'string'
        && req.headers.authorization.match(/^Bearer\s+(\S+)$/i);
    const token = match?.[1];
    if (!token?.startsWith(`${MCP_KEY_PREFIX}.`)) return authenticateIntegration(req, res, next);
    try {
        req.integration = await resolveMcpKey(token);
        next();
    } catch (error) {
        next(error);
    }
};
