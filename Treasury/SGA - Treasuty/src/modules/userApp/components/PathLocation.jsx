import { Fragment } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import './PathLocation.css';

export function PathLocation() {
    const location = useLocation();
    const navigate = useNavigate();
    const segments = location.pathname.split('/').filter(Boolean);

    if (segments[0] !== 'SGA_treasury' || segments.length < 3) return null;

    const sections = segments.slice(3);

    const handlePathMovement = (index) => {
        if (index === sections.length - 1) return;
        navigate('/' + segments.slice(0, index + 4).join('/'));
    };

    return (
        <div className="PathLocation">
            {sections.map((section, index) => (
                <Fragment key={index}>
                    {index > 0 && <i className="fa-solid fa-angle-right" aria-hidden="true" />}
                    <span
                        role={index < sections.length - 1 ? 'link' : undefined}
                        tabIndex={index < sections.length - 1 ? 0 : undefined}
                        aria-current={index === sections.length - 1 ? 'page' : undefined}
                        onClick={() => handlePathMovement(index)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') handlePathMovement(index);
                        }}
                    >
                        {section}
                    </span>
                </Fragment>
            ))}
        </div>
    );
}
