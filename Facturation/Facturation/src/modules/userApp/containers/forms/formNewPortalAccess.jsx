import { useState } from "react";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormInput } from "../../components/FormInput";
import { PasswordInput } from "../../components/passwordInput";
import { SearchinList } from "../../components/SearchInList";
import { FormButton } from "../../components/FormButton";
import { useAlert, useNotifications } from "../../../../context/context";
import './formNewPortalAccess.css';

const MIN_PASSWORD_LENGTH = 8;

const oneYearFromToday = () => {
    const date = new Date();
    date.setFullYear(date.getFullYear() + 1);
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Acceso general del tercero a su portal; de él cuelgan las personas.
export function FormNewPortalAccess({ request, reloadFun, alertId, portal, defaultMail, responsibles, currentUserId }) {
    const { popOutAlert } = useAlert();
    const { addNotification } = useNotifications();
    const current = responsibles.find(user => Number(user.id) === Number(currentUserId));
    const [mail, setMail] = useState(defaultMail);
    const [pass, setPass] = useState('');
    const [responsibleId, setResponsibleId] = useState(current?.id ?? '');
    const [expiresOn, setExpiresOn] = useState(oneYearFromToday);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const createAccess = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);
        try {
            await request('createAccess', { mail, pass, responsible_id: responsibleId, expires_on: expiresOn });
            addNotification({ type: 'aproved', title: 'Acceso creado', description: `El tercero ya puede entrar al portal de ${portal.toLowerCase()}.` });
            reloadFun?.();
            popOutAlert(alertId);
        } catch (requestError) {
            setError(requestError?.message ?? 'No fue posible crear el acceso.');
            setLoading(false);
        }
    };

    return (
        <div className="formNewPortalAccess">
            <BoldTitle text={'Crear acceso portal'} />
            <DescriptionSpan text={`Portal de ${portal.toLowerCase()}.`} />
            <form onSubmit={createAccess}>
                <FormInput title={'Correo de ingreso'} type={'email'} value={mail} action={setMail} disabled={loading} autoComplete="off" placeholder={'correo@empresa.com'} />
                <PasswordInput title={'Contraseña'} value={pass} action={setPass} minLength={MIN_PASSWORD_LENGTH} disabled={loading} />
                <SearchinList title={'Responsable interno'} placeHolder={'Buscar usuario'} disabled={loading}
                    list={responsibles.map(user => ({ text: user.name, value: user.id }))}
                    defaultValue={current ? { text: current.name, value: current.id } : undefined}
                    action={setResponsibleId} />
                <FormInput title={'Vence el'} type={'date'} value={expiresOn} action={setExpiresOn} disabled={loading} />
                {error && <p className="formError" role="alert">{error}</p>}
                <FormButton type="submit" text={'Crear acceso'} loading={loading} disabled={loading} />
            </form>
        </div>
    );
}
