import { BoldTitle } from '../userApp/components/BoldTitle';
import './LoginPage.css';
import React, { useState } from 'react';
import { postInfo } from '../../utils/functions';
import { FormButton } from '../userApp/components/FormButton';
import { FormInput } from '../userApp/components/FormInput';
import {ButtonAccounts} from './components/ButtonAccounts'
import { useNavigate } from 'react-router-dom';
import { usePointerTrail } from '../userApp/hooks/usePointerTrail';
import sgaLogo from '../../assets/sgaLogo.png';

export function Login() {
    const trailCanvasRef = usePointerTrail({ colorToken: '--descriptionText' });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [mail, setMail] = useState('');
    const [pass, setPass] = useState('');
    const [visiblePassword,setVisblePassword] = useState(false);
    const navigate = useNavigate();

    const handleRedirect = (info)=>{
        console.log(info)
        console.log(`/SGA_management/${info.company_key}/${(info.user_key)}/`)
        navigate(`/SGA_management/${info.company_key}/${(info.user_key)}/`)
    }

    const sendLogIn = async(event) => {
        event.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const formInfo = { mail, pass };
            const res = await postInfo("/externalAccess/logIn", formInfo);
            if (res?.status === 'OK') {
                handleRedirect(res.data)
                return;
            }

            setError("Contraseña o usuario incorrecta");
        } catch {
            setError("Contraseña o usuario incorrecta");
        } finally {
            setLoading(false);
        }
    };


    return (
        <div className="LoginPage">
        <canvas ref={trailCanvasRef} className="loginTrail" aria-hidden="true" />
        <header className="loginHeader">
            <img src={sgaLogo} alt="" />
            <span>SGA360</span>
        </header>
        <div className="Card">
            <aside className="loginAnnouncements" aria-label="Novedades de SGA360">
                <div className="loginAnnouncementContent">
                    <span className="loginAnnouncementLabel">
                        <i className="bi bi-megaphone"/>
                        NOVEDADES
                    </span>
                    <h2>Pronto llega SGA 0.5.0</h2>
                    <p>Se acerca una actualización importante de SGA. Prepárate para descubrir sus novedades.</p>
                </div>
            </aside>
            <div className="loginContent">
            <div className="CardTitle">
            <BoldTitle text={'Iniciar Sesión'}/>
            <h2>SGA - Proveedores</h2>
            </div>
            <form className="Form" id="loginForm" autoComplete="off" onSubmit={(e) => {
                    e.preventDefault();
                    sendLogIn(e);
                }}>
                <div className="fields">
                    <FormInput title={"Email"} placeholder={"Correo@gmail.com"} type={"email"} value={mail} action={setMail}/>
                    <FormInput title={"Contraseña"} placeholder={"****"} type={visiblePassword? 'Text':"password"} value={pass} action={setPass} children={
                        <button type="button" className="setVisPass" aria-label={visiblePassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setVisblePassword(!visiblePassword)}>
                            <i className={`fa-regular fa-eye${visiblePassword ? '-slash' : ''}`} aria-hidden="true" />
                        </button>
                    }/>
                </div>
                <FormButton text={"Iniciar Sesión"} loading={loading} disabled={loading}/>

                {error && <div className="error" role="alert">{error}</div>}

                <a href="#" className="forgot">Contraseña olvidada</a>
            </form>

            <div className="LoginAccounts">
                <ButtonAccounts 
                    children={<img src='https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Google_Favicon_2025.svg/960px-Google_Favicon_2025.svg.png'/>}
                    text={"Continuar con Google"}/>
                <ButtonAccounts icon={"fa-brands fa-apple"} text={"Continuar con Apple"}/>
            </div>
            </div>
        </div>
        </div>
    );
}
