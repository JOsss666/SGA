import { useState } from "react";
import { FormInput } from "./FormInput";
import './passwordInput.css';

export function PasswordInput({ title, value, action, minLength, disabled }) {
    const [visible, setVisible] = useState(false);

    return (
        <div className="passwordInput">
            <FormInput title={title} value={value} action={action} minLength={minLength} disabled={disabled}
                type={visible ? 'text' : 'password'} autoComplete="new-password" placeholder={`Mínimo ${minLength} caracteres`}>
                <button type="button" className="visibilityButton" onClick={() => setVisible(current => !current)}
                    aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible}
                    title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                    <i className={`fa-regular ${visible ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
                </button>
            </FormInput>
        </div>
    );
}
