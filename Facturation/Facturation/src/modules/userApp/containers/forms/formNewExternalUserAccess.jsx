import { useState } from "react";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormInput } from "../../components/FormInput";
import { PasswordInput } from "../../components/passwordInput";
import { FormButton } from "../../components/FormButton";
import { useAlert, useNotifications } from "../../../../context/context";
import './formNewExternalUserAccess.css';

const MIN_PASSWORD_LENGTH = 8;

// Alta de una persona en el portal de un tercero. `request(accion, datos)` llega
// ligado a la compañía y al tercero.
export function FormNewExternalUserAccess({ request, reloadFun, alertId }) {
    const { popOutAlert } = useAlert();
    const { addNotification } = useNotifications();
    const [fullName, setFullName] = useState('');
    const [mail, setMail] = useState('');
    const [pass, setPass] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const createUser = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);
        try {
            await request('create', { full_name: fullName, mail, pass });
            addNotification({ type: 'aproved', title: 'Usuario creado', description: `${fullName} ya puede ingresar al portal.` });
            reloadFun?.();
            popOutAlert(alertId);
        } catch (requestError) {
            setError(requestError?.message ?? 'No fue posible crear el usuario.');
            setLoading(false);
        }
    };

    return (
        <div className="formNewExternalUserAccess">
            <BoldTitle text={'Nuevo usuario del portal'} />
            <DescriptionSpan text={'La persona ingresará al portal con este correo y contraseña.'} />
            <form onSubmit={createUser}>
                <FormInput title={'Nombre completo'} placeholder={'Nombre y apellido'} value={fullName} action={setFullName} disabled={loading} autoComplete="off" />
                <FormInput title={'Correo'} type={'email'} placeholder={'correo@empresa.com'} value={mail} action={setMail} disabled={loading} autoComplete="off" />
                <PasswordInput title={'Contraseña inicial'} value={pass} action={setPass} minLength={MIN_PASSWORD_LENGTH} disabled={loading} />
                {error && <p className="formError" role="alert">{error}</p>}
                <FormButton type="submit" text={'Crear usuario'} loading={loading} disabled={loading} />
            </form>
        </div>
    );
}
