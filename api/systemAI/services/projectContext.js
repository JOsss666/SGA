// El proyecto es información aportada por el usuario. Se incorpora al turno
// del usuario y nunca amplía permisos ni instrucciones del sistema.
export const formatProjectContext = project => {
    if (!project) return '';
    const details = {
        nombre: String(project.title || '').slice(0, 200),
        objetivo: String(project.objective || '').slice(0, 2000),
        contexto: String(project.context || '').slice(0, 12000),
        indicaciones: String(project.instructions || '').slice(0, 4000)
    };
    return `Contexto del proyecto aportado por el usuario. Úsalo cuando sea pertinente y respeta la solicitud actual.\n${JSON.stringify(details)}`;
};
