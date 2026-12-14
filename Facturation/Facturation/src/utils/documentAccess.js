// Permiso del rol para crear un tipo de documento (services.sga.AI.documents).
export const canCreateDocument = (userConfig, documentType) => {
    const permission = userConfig?.access?.services?.sga?.AI?.documents?.[documentType];
    return permission?.overAll === true || permission?.create === true;
};
