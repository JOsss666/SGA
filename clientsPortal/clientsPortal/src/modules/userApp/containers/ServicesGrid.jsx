import { useParams } from "react-router-dom"
import './ServicesGrid.css'
import { useAppInfo } from "../../../context/context";

const tools = [
    { text: 'TeraCloud', img: 'https://cdnmain.sga360.co/Branding/TeraCloude%20logo.png' },
    { text: 'Calendario', img: 'https://cdnmain.sga360.co/Branding/CalendarLogo.png' },
    { text: 'Ctools', img: 'https://cdnmain.sga360.co/Branding/Ctools%20logo%20v2.png' },
];

export function ServicesGrid(){
    const params = useParams();
    const {userConfig} = useAppInfo();

    let services = [
        ...(userConfig.access.modules.management.use == true ? [{
            text:'Admin',
            img:'https://cdnmain.sga360.co/Branding/AdministrationLogo.png',
            path:`https://management.sga360.co/SGA_management/${params.company_key}/${params.user_key}/`
        }] : []),
        ...(userConfig.access.modules.inventory.use == true ? [{
            text:'Inventarios',
            img:'https://cdnmain.sga360.co/Branding/InventoryLogo.png',
            path:`https://inventory.sga360.co/SGA_INVENTORY/${params.company_key}/${params.user_key}/`
        }] : []),
        ...(userConfig.access.modules.process.use == true ? [{
            text:'Procesos',
            img:'https://cdnmain.sga360.co/Branding/ProcessIcon.png',
            path:`https://process.sga360.co/SGA_process/${params.company_key}/${params.user_key}/`
        }] : []),
        ...(userConfig.access.modules.facturation.use == true ? [{
            text:'Facturación',
            img:'https://cdnmain.sga360.co/Branding/FacturartionLogo.png',
            path:`https://facturation.sga360.co/SGA_management/${params.company_key}/${params.user_key}/`
        }] : []),
        ...(userConfig.access.modules.contability.use == true ? [{
            text:'Contabilidad',
            img:'https://cdnmain.sga360.co/Branding/ContabilityLogo.png',
            path:`https://process.sga360.co/SGA_process/${params.company_key}/${params.user_key}/`
        }] : []),
        ...(userConfig.access.modules.treasury.use == true ? [{
            text:'Tesoreria',
            img:'https://cdnmain.sga360.co/Branding/TreasuryLogo.png',
            path:`https://treasury.sga360.co/SGA_treasury/${params.company_key}/${params.user_key}/`
        }] : []),
    ].filter(Boolean); // Seguridad extra para eliminar cualquier nulo/falso

    return(
        <section className="ServicesGrid" id="servicesGrid" aria-labelledby="servicesGridTitle">
            <div className="servicesGridPanel">
                <h2 id="servicesGridTitle" className="servicesGridTitle">Tus módulos</h2>
                <div className="servicesGridList">
                    {services.map((element, index) => (
                        <a className="serviceBubble" key={element.text} href={element.path} target="_blank" rel="noopener noreferrer" aria-label={`${element.text} (abre en una pestaña nueva)`} style={{ '--serviceIndex': index }}>
                            <img src={element.img} alt="" />
                            <span>{element.text}</span>
                        </a>
                    ))}
                    {services.length === 0 && (
                        <p className="servicesGridEmpty">No hay módulos disponibles.</p>
                    )}
                </div>
            </div>
            <section className="servicesGridPanel" aria-labelledby="servicesGridToolsTitle">
                <h2 id="servicesGridToolsTitle" className="servicesGridTitle">Herramientas</h2>
                <div className="servicesGridList">
                    {tools.map((tool, index) => (
                        <div className="serviceBubble" key={tool.text} style={{ '--serviceIndex': services.length + index }}>
                            <img src={tool.img} alt="" />
                            <span>{tool.text}</span>
                        </div>
                    ))}
                </div>
            </section>
        </section>
    )
}
