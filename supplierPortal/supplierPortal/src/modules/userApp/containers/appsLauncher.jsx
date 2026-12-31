import { useEffect, useRef, useState } from 'react';
import { iconHandler } from '../../../utils/utils';
import { ServicesGrid } from './ServicesGrid';
import './appsLauncher.css';

export function AppsLauncher() {
    const [visibleApps, setVisibleApps] = useState(false);
    const launcherRef = useRef(null);
    const buttonRef = useRef(null);

    useEffect(() => {
        if (!visibleApps) return undefined;
        const closeOnOutsideClick = event => {
            if (!launcherRef.current?.contains(event.target)) setVisibleApps(false);
        };
        const closeOnEscape = event => {
            if (event.key !== 'Escape') return;
            setVisibleApps(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('pointerdown', closeOnOutsideClick);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsideClick);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [visibleApps]);

    return (
        <div className="appsLauncher" ref={launcherRef}>
            <button ref={buttonRef} type="button" className="ButtonMenu appsLauncherToggle" onClick={() => setVisibleApps(value => !value)} title="Mis aplicaciones" aria-label="Mis aplicaciones" aria-expanded={visibleApps} aria-controls="servicesGrid">
                {iconHandler.grid}
            </button>
            {visibleApps && <ServicesGrid/>}
        </div>
    );
}
