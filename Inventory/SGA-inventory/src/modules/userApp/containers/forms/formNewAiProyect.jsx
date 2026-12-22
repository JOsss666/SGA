import { useState } from 'react';
import { useAlert, useNotifications } from '../../../../context/context';
import { BoldTitle } from '../../components/BoldTitle';
import { FormButton } from '../../components/FormButton';
import { FormInput } from '../../components/FormInput';
import './formNewAiProyect.css';

export const AI_PROJECT_FORM_ALERT = 'ai-project-form';

// Crea un proyecto de IA o, si recibe `project`, edita el existente.
export function FormNewAiProyect({ project, onSave }) {
    // Requirements
    const { popOutAlert } = useAlert();
    const { addNotification } = useNotifications();

    // Control
    const [loading, setLoading] = useState(false);

    // Form info
    const [title, setTitle] = useState(project?.title ?? '');
    const [objective, setObjective] = useState(project?.objective ?? '');
    const [context, setContext] = useState(project?.context ?? '');
    const [instructions, setInstructions] = useState(project?.instructions ?? '');

    const saveProject = async event => {
        event.preventDefault();
        if (loading || !title.trim()) return;
        setLoading(true);
        try {
            await onSave(project?.id, { title, objective, context, instructions });
            addNotification({
                type: 'aproved',
                title: project ? 'Proyecto actualizado' : 'Proyecto creado',
                description: `El proyecto ${title.trim()} se guardó correctamente.`
            });
            popOutAlert(AI_PROJECT_FORM_ALERT);
        } catch (error) {
            addNotification({
                type: 'error',
                title: 'No se pudo guardar el proyecto',
                description: error.message || 'Inténtalo nuevamente.'
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="formNewAiProyect">
            <BoldTitle text={project ? 'Editar proyecto' : 'Nuevo proyecto'}/>
            <form onSubmit={saveProject} aria-label={project ? 'Editar proyecto' : 'Crear proyecto'}>
                <FormInput title="Nombre" value={title} action={setTitle} maxLength={200} disabled={loading}
                    placeholder="Nombre del proyecto"/>
                <FormInput title="Objetivo" textArea value={objective} action={setObjective} maxLength={2000}
                    disabled={loading} placeholder="Qué se quiere lograr"/>
                <FormInput title="Contexto" textArea value={context} action={setContext} maxLength={12000}
                    disabled={loading} placeholder="Antecedentes, alcance y trabajo relacionado"/>
                <FormInput title="Indicaciones" textArea value={instructions} action={setInstructions} maxLength={4000}
                    disabled={loading} placeholder="Preferencias o criterios para las respuestas"/>
                <p className="formNewAiProyectHint">El asistente usará esta información en los chats del proyecto.</p>
                <FormButton type="submit" text={loading ? 'Guardando proyecto...' : project ? 'Guardar cambios' : 'Crear proyecto'}
                    loading={loading} disabled={loading || !title.trim()}/>
            </form>
        </div>
    );
}
