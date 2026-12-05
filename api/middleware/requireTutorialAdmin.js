import SessionError from '../errors/SessionError.js';

// Los tutoriales se publican para todas las compañías, así que solo los administran
// usuarios de la(s) compañía(s) indicadas en TUTORIALS_ADMIN_COMPANY_IDS
// (ids separados por coma). Sin configurar, nadie puede administrar.
// Debe ir después de authenticateSession y requireCompanyAccess.
export const requireTutorialAdmin = (req, res, next) => {
    const allowed = String(process.env.TUTORIALS_ADMIN_COMPANY_IDS ?? '')
        .split(',')
        .map(value => Number(value.trim()))
        .filter(value => Number.isSafeInteger(value) && value > 0);

    if (req.auth?.userId && allowed.includes(req.auth.companyId)) return next();

    return next(new SessionError('No tiene permiso para administrar tutoriales.', {
        statusCode: 403,
        code: 'TUTORIAL_ADMIN_REQUIRED'
    }));
};
