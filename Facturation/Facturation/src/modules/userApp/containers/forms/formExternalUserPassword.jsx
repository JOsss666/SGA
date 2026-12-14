import { useState } from "react";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { PasswordInput } from "../../components/passwordInput";
import { FormButton } from "../../components/FormButton";
import { useAlert, useNotifications } from "../../../../context/context";
import './formExternalUserPassword.css';

const MIN_PASSWORD_LENGTH = 8;

export function FormExternalUserPassword({ user, request, reloadFun, alertId }) {
    const { popOutAlert } = useAlert();
    const { addNotification } = useNotifications();
    const [pass, setPass] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const changePassword = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);
        try {
            await request('resetPassword', { external_user_id: user.id, pass });
            addNotification({ type: 'aproved', title: 'Contraseña actualizada', description: `${user.full_name} debe ingresar con la nueva contraseña.` });
            reloadFun?.();
            popOutAlert(alertId);
        } catch (requestError) {
            setError(requestError?.message ?? 'No fue posible cambiar la contraseña.');
            setLoading(false);
        }
    };

    return (
        <div className="formExternalUserPassword">
            <BoldTitle text={'Cambiar contraseña'} />
            <DescriptionSpan text={`${user.full_name} (${user.mail}). Sus enlaces anteriores dejarán de funcionar.`} />
            <form onSubmit={changePassword}>
                <PasswordInput title={'Nueva contraseña'} value={pass} action={setPass} minLength={MIN_PASSWORD_LENGTH} disabled={loading} />
                {error && <p className="formError" role="alert">{error}</p>}
                <FormButton type="submit" text={'Guardar contraseña'} loading={loading} disabled={loading} />
            </form>
        </div>
    );
}
