import { useState } from "react";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormButton } from "../../components/FormButton";
import { useAlert, useNotifications } from "../../../../context/context";
import './confirmExternalUser.css';

export function ConfirmExternalUser({ title, description, confirmText, successTitle, danger, onConfirm, alertId }) {
    const { popOutAlert } = useAlert();
    const { addNotification } = useNotifications();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const confirm = async () => {
        setError('');
        setLoading(true);
        try {
            await onConfirm();
            addNotification({ type: 'aproved', title: successTitle, description: 'Los cambios quedaron guardados.' });
            popOutAlert(alertId);
        } catch (requestError) {
            setError(requestError?.message ?? 'No fue posible completar la acción.');
            setLoading(false);
        }
    };

    return (
        <div className={`confirmExternalUser ${danger ? 'danger' : ''}`}>
            <BoldTitle text={title} />
            <DescriptionSpan text={description} />
            {error && <p className="confirmError" role="alert">{error}</p>}
            <div className="confirmActions">
                <FormButton type="button" text={'Cancelar'} negative disabled={loading} onClick={() => popOutAlert(alertId)} />
                <FormButton type="button" className="confirmButton" text={confirmText} loading={loading} disabled={loading} onClick={confirm} />
            </div>
        </div>
    );
}
