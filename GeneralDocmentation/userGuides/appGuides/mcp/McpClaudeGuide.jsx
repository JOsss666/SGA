import { useState } from 'react'
import './McpClaudeGuide.css'

// Guías de uso centralizadas: GeneralDocmentation/userGuides/appGuides.
// Se importan desde los módulos con el alias @appGuides. No dependen de
// componentes de ningún módulo.
//
// Guía ilustrada para conectar el MCP de SGA360 con Claude Code, desde la app
// de escritorio o desde la terminal. Las "imágenes" son maquetas en HTML/CSS
// (se adaptan al tema y no exponen la llave real); los marcadores numerados
// señalan dónde actuar en cada paso.

const MASKED_KEY = 'sgamcp.mcp-c••••.••••••••';

function Marker({n, label}){
    return(
        <span className="guideMarker" aria-hidden="true">
            <b>{n}</b>{label && <em>{label}</em>}
        </span>
    )
}

function Window({title, children, variant = 'terminal'}){
    return(
        <div className={`guideWindow ${variant}`}>
            <div className="guideWindowBar" aria-hidden="true">
                <i/><i/><i/>
                <span>{title}</span>
            </div>
            <div className="guideWindowBody">{children}</div>
        </div>
    )
}

function Step({n, title, children, figure, caption}){
    return(
        <li className="guideStep">
            <div className="guideStepText">
                <span className="guideStepNumber" aria-hidden="true">{n}</span>
                <div>
                    <h4>{title}</h4>
                    {children}
                </div>
            </div>
            <figure className="guideShot" aria-label={caption}>
                {figure}
                <figcaption>{caption}</figcaption>
            </figure>
        </li>
    )
}

function CopyFieldShot({label, value, markerLabel}){
    return(
        <Window title="SGA360 · Ajustes · MCP" variant="app">
            <div className="fakeButton">Generar conexión<Marker n={1} label="Solo si aún no la tienes"/></div>
            <div className="fakeField">
                <small>{label}</small>
                <div>
                    <span className="fakeValue">{value}</span>
                    <span className="fakeCopy mark">Copiar</span>
                    <Marker n={2} label={markerLabel}/>
                </div>
            </div>
        </Window>
    )
}

// Capturas reales de la app de Claude Code, alojadas en Cloudflare R2 (CDN).
// Se suben con appGuides/upload-guide-image.mjs, que tapa la llave y devuelve
// la URL; aquí solo se pega esa URL. Mientras falte una, se muestra un aviso.
// Los recuadros naranjas y sus números ya vienen dibujados en cada captura.
const CDN = 'https://cdnmain.sga360.co/static/userGuides/mcp';
const SHOTS = {
    'claude-app-01-code': `${CDN}/claude-app-01-code-108b3483ad8c.webp`,
    'claude-app-02-sga': `${CDN}/claude-app-02-sga-027301bb31e2.webp`,
    'claude-app-03-mensaje': `${CDN}/claude-app-03-mensaje-3e2f4d4de872.webp`,
    'claude-app-04-permiso': `${CDN}/claude-app-04-permiso-ad8884603bc5.webp`,
    'claude-app-05-uso': null,
    'codex-app-01-nuevo': `${CDN}/codex-app-01-nuevo-62be59e030a3.webp`,
    'codex-app-02-sga': `${CDN}/codex-app-02-sga-a649a9258f67.webp`,
    'codex-app-03-mensaje': `${CDN}/codex-app-03-mensaje-6f9d528bb888.webp`,
    'codex-app-04-permiso': `${CDN}/codex-app-04-permiso-7ce802aa438d.webp`,
    'codex-app-05-uso': null
};

function GuideImage({name, alt}){
    const [failed,setFailed] = useState(false);
    const src = SHOTS[name];
    if(!src || failed){
        return(
            <div className="guideImageMissing" role="img" aria-label={alt}>
                <b>Captura pendiente</b>
                <span>{alt}</span>
            </div>
        )
    }
    return(
        <div className="guideImage">
            <img src={src} alt={alt} loading="lazy" onError={()=>setFailed(true)}/>
        </div>
    )
}

function AppGuide(){
    return(
        <ol className="guideSteps">
            <Step n={1} title="Abre la app de Claude en la sección Code"
                caption="App de Claude: sección Code y botón de nueva sesión"
                figure={<GuideImage name="claude-app-01-code" alt="App de Claude con la sección Code abierta"/>}>
                <p>Instala la app de escritorio de Claude (Mac o Windows) e inicia sesión. Entra a la sección <b>Code</b> (1) y pulsa <b>Crear</b> (2) para abrir una nueva sesión en cualquier carpeta. En el cuadro de texto (3) pegarás el mensaje de conexión.</p>
            </Step>

            <Step n={2} title="Copia el mensaje de conexión"
                caption="Pantalla MCP de SGA360: campo con el mensaje para la app"
                figure={<GuideImage name="claude-app-02-sga" alt="Pantalla MCP de SGA360 con el botón para copiar el mensaje"/>}>
                <p>En esta pantalla copia el campo <b>Mensaje para la app Claude Code</b> con su botón de copiar (1). Ya incluye la URL y tu llave. Si aún no tienes una conexión, primero pulsa <b>Generar conexión</b> (2).</p>
            </Step>

            <Step n={3} title="Pega el mensaje y envíalo"
                caption="App de Claude: mensaje de conexión pegado en el cuadro de texto"
                figure={<GuideImage name="claude-app-03-mensaje" alt="Sesión de Claude Code con el mensaje de conexión pegado"/>}>
                <p>Pega el mensaje en el cuadro de texto de la sesión (1) y envíalo con Enter. Claude se encarga de registrar la conexión por ti.</p>
            </Step>

            <Step n={4} title="Permite que Claude ejecute la conexión"
                caption="App de Claude: solicitud de permiso para registrar el servidor sga"
                figure={<GuideImage name="claude-app-04-permiso" alt="Claude Code pidiendo permiso para ejecutar el comando de conexión"/>}>
                <p>Claude te pedirá permiso antes de ejecutar el comando (1). Revisa que diga <code>sga</code> y la URL de SGA360, y pulsa <b>Permitir siempre</b> (2). Al terminar te confirmará que quedó conectado.</p>
            </Step>

            <Step n={5} title="Abre una sesión nueva y pregúntale por tu empresa"
                caption="App de Claude: nueva sesión usando una herramienta de SGA360"
                figure={<GuideImage name="claude-app-05-uso" alt="Claude Code respondiendo con datos de SGA360"/>}>
                <p>La conexión se carga al iniciar cada sesión, así que abre una <b>nueva sesión</b> y pregunta en lenguaje natural. La primera vez que Claude use una herramienta de SGA360 te pedirá permiso.</p>
            </Step>
        </ol>
    )
}

function TerminalGuide({url}){
    return(
        <ol className="guideSteps">
            <Step n={1} title="Instala Claude Code"
                caption="Terminal: instalación de Claude Code con npm"
                figure={
                    <Window title="Terminal">
                        <p><span className="prompt">$</span> <span className="mark">npm install -g @anthropic-ai/claude-code</span><Marker n={1} label="Pega y presiona Enter"/></p>
                        <p className="muted">added 1 package in 4s</p>
                        <p><span className="prompt">$</span> claude --version</p>
                        <p className="muted">2.x.x (Claude Code)</p>
                    </Window>
                }>
                <p>Abre la terminal de tu computador (en Windows, PowerShell) y ejecuta el comando de instalación. Necesitas Node.js 18 o superior. Si <code>claude --version</code> muestra una versión, ya lo tienes.</p>
            </Step>

            <Step n={2} title="Copia el comando de conexión"
                caption="Pantalla MCP de SGA360: botón para copiar el comando de Claude Code"
                figure={<CopyFieldShot label="Comando para Claude Code (terminal)"
                    value="claude mcp add --transport http --scope user sga …" markerLabel="Copia el comando"/>}>
                <p>En esta pantalla pulsa <b>Generar conexión</b> si aún no tienes una y copia el campo <b>Comando para Claude Code (terminal)</b>. Ya incluye la URL y tu llave.</p>
            </Step>

            <Step n={3} title="Pega el comando en la terminal"
                caption="Terminal: registro del servidor MCP sga en Claude Code"
                figure={
                    <Window title="Terminal">
                        <p className="wrap"><span className="prompt">$</span> claude mcp add --transport http <span className="mark">--scope user</span><Marker n={1} label="Disponible en todos tus proyectos"/> <span className="mark">sga</span><Marker n={2} label="Nombre del servidor"/> {url} --header "Authorization: Bearer <span className="mark">{MASKED_KEY}</span><Marker n={3} label="Tu llave (no la compartas)"/>"</p>
                        <p className="ok">Added HTTP MCP server sga with URL: {url} to user config</p>
                    </Window>
                }>
                <p>Pega el comando y presiona Enter. <code>--scope user</code> deja la conexión guardada para todos tus proyectos, así que no tendrás que volver a hacerlo.</p>
            </Step>

            <Step n={4} title="Verifica la conexión"
                caption="Terminal: claude mcp list muestra sga conectado"
                figure={
                    <Window title="Terminal">
                        <p><span className="prompt">$</span> claude mcp list</p>
                        <p className="muted">Checking MCP server health…</p>
                        <p className="wrap">sga: {url} (HTTP) - <span className="ok mark">✓ Connected</span><Marker n={1} label="Debe decir Connected"/></p>
                    </Window>
                }>
                <p>Ejecuta <code>claude mcp list</code>. Debe aparecer <b>sga</b> con <b>✓ Connected</b>. Si aparece <b>Failed</b>, genera una nueva conexión aquí y repite el paso 3.</p>
            </Step>

            <Step n={5} title="Pregúntale a Claude por tu empresa"
                caption="Claude Code usando una herramienta de SGA360 para responder"
                figure={
                    <Window title="claude">
                        <p><span className="prompt">&gt;</span> <span className="mark">¿Cuánto vendimos esta semana?</span><Marker n={1} label="Escribe tu pregunta"/></p>
                        <p className="tool">● sga - consultar ventas (MCP)<Marker n={2} label="Claude usa SGA360"/></p>
                        <p className="muted">  ⎿ Permitir esta herramienta? 1. Sí  2. Sí, no volver a preguntar</p>
                        <p>Esta semana se registraron … facturas de venta por un total de …</p>
                    </Window>
                }>
                <p>Ejecuta <code>claude</code> y pregunta en lenguaje natural. La primera vez que use una herramienta de SGA360 te pedirá permiso; elige <b>no volver a preguntar</b> para no repetirlo. Con <code>/mcp</code> dentro de Claude ves el estado de la conexión.</p>
            </Step>
        </ol>
    )
}

function CodexAppGuide(){
    return(
        <ol className="guideSteps">
            <Step n={1} title="Abre la app de Codex y crea un chat nuevo"
                caption="App de Codex: botón de chat nuevo y cuadro de texto"
                figure={<GuideImage name="codex-app-01-nuevo" alt="App de Codex con un chat nuevo abierto"/>}>
                <p>Instala la app de Codex e inicia sesión con tu cuenta de ChatGPT. Pulsa <b>Chat nuevo</b> (1) y deja que trabaje en <b>Esta computadora</b>. En el cuadro de texto (2) pegarás el mensaje de conexión.</p>
            </Step>

            <Step n={2} title="Copia el mensaje de conexión"
                caption="Pantalla MCP de SGA360: campo con el mensaje para la app Codex"
                figure={<GuideImage name="codex-app-02-sga" alt="Pantalla MCP de SGA360 con el botón para copiar el mensaje para Codex"/>}>
                <p>En esta pantalla copia el campo <b>Mensaje para la app Codex</b> con su botón de copiar (1). Ya incluye la URL y tu llave. Si aún no tienes una conexión, primero pulsa <b>Generar conexión</b> (2).</p>
            </Step>

            <Step n={3} title="Pega el mensaje y envíalo"
                caption="App de Codex: mensaje de conexión pegado en el cuadro de texto"
                figure={<GuideImage name="codex-app-03-mensaje" alt="Tarea de Codex con el mensaje de conexión pegado"/>}>
                <p>Pega el mensaje en el cuadro de texto (1) y envíalo con el botón de enviar (2). Codex agregará la conexión a su archivo de configuración por ti.</p>
            </Step>

            <Step n={4} title="Confirma que Codex guardó la conexión"
                caption="App de Codex: confirmación del cambio en ~/.codex/config.toml"
                figure={<GuideImage name="codex-app-04-permiso" alt="Codex confirmando que agregó el servidor MCP a config.toml"/>}>
                <p>Codex te confirmará que agregó el servidor a <code>~/.codex/config.toml</code> (1). Si te pide aprobación para editar el archivo, revisa que agregue el bloque <code>[mcp_servers.sga]</code> con la URL de SGA360 y apruébalo.</p>
            </Step>

            <Step n={5} title="Abre una tarea nueva y pregúntale por tu empresa"
                caption="App de Codex: tarea nueva usando una herramienta de SGA360"
                figure={<GuideImage name="codex-app-05-uso" alt="Codex respondiendo con datos de SGA360"/>}>
                <p>La configuración se carga al iniciar, así que cierra y abre Codex o crea una <b>tarea nueva</b> y pregunta en lenguaje natural, por ejemplo «¿Cuánto vendimos esta semana?».</p>
            </Step>
        </ol>
    )
}

function CodexGuide({url}){
    return(
        <ol className="guideSteps">
            <Step n={1} title="Instala Codex"
                caption="Terminal: instalación de Codex con npm"
                figure={
                    <Window title="Terminal">
                        <p><span className="prompt">$</span> <span className="mark">npm install -g @openai/codex</span><Marker n={1} label="Pega y presiona Enter"/></p>
                        <p><span className="prompt">$</span> codex --version</p>
                        <p className="muted">codex-cli 0.x.x</p>
                    </Window>
                }>
                <p>Abre la terminal de tu computador (en Windows, PowerShell) e instala Codex, el agente de ChatGPT. Necesitas Node.js 18 o superior. La primera vez que ejecutes <code>codex</code> te pedirá iniciar sesión con tu cuenta de ChatGPT.</p>
            </Step>

            <Step n={2} title="Copia la configuración para Codex"
                caption="Pantalla MCP de SGA360: botón para copiar la configuración de Codex"
                figure={<CopyFieldShot label="Configuración para Codex (~/.codex/config.toml)"
                    value="[mcp_servers.sga] url = …" markerLabel="Copia la configuración"/>}>
                <p>En esta pantalla pulsa <b>Generar conexión</b> si aún no tienes una y copia el campo <b>Configuración para Codex</b>. Ya incluye la URL y tu llave.</p>
            </Step>

            <Step n={3} title="Pégala en el archivo de configuración de Codex"
                caption="Archivo ~/.codex/config.toml con el servidor sga"
                figure={
                    <Window title="~/.codex/config.toml">
                        <p className="mark">[mcp_servers.sga]</p><Marker n={1} label="Nombre del servidor"/>
                        <p className="wrap">url = "{url}"</p>
                        <p className="wrap">http_headers = {'{'} Authorization = "Bearer <span className="mark">{MASKED_KEY}</span><Marker n={2} label="Tu llave (no la compartas)"/>" {'}'}</p>
                    </Window>
                }>
                <p>Abre el archivo <code>~/.codex/config.toml</code> (en Windows, <code>%USERPROFILE%\.codex\config.toml</code>); si no existe, créalo. Pega la configuración al final y guarda. Queda disponible en todas tus sesiones de Codex.</p>
            </Step>

            <Step n={4} title="Verifica la conexión"
                caption="Codex: el comando /mcp muestra el servidor sga"
                figure={
                    <Window title="codex">
                        <p><span className="prompt">›</span> <span className="mark">/mcp</span><Marker n={1} label="Escribe /mcp"/></p>
                        <p className="wrap">sga · {url}</p>
                        <p className="ok mark">Tools: get_facturation_sell_invoices, get_third_parties, …</p><Marker n={2} label="Debe listar herramientas"/>
                    </Window>
                }>
                <p>Ejecuta <code>codex</code> y escribe <code>/mcp</code>. Debe aparecer <b>sga</b> con sus herramientas. Si no aparece, revisa que el archivo se haya guardado y abre Codex de nuevo.</p>
            </Step>

            <Step n={5} title="Pregúntale a Codex por tu empresa"
                caption="Codex usando una herramienta de SGA360 para responder"
                figure={
                    <Window title="codex">
                        <p><span className="prompt">›</span> <span className="mark">¿Cuánto vendimos esta semana?</span><Marker n={1} label="Escribe tu pregunta"/></p>
                        <p className="tool">• sga.get_facturation_sell_invoices<Marker n={2} label="Codex usa SGA360"/></p>
                        <p>Esta semana se registraron … facturas de venta por un total de …</p>
                    </Window>
                }>
                <p>Pregunta en lenguaje natural. Codex elige la herramienta de SGA360 que necesita y puede pedirte aprobación antes de usarla.</p>
            </Step>
        </ol>
    )
}

// Pestañas de la guía, con el mismo estilo que las secciones de detalle de
// terceros (texto azul y barra degradada que se desliza).
const GUIDE_TABS = [
    {id:'claude-app', label:'Claude Code', children: <i className="bi bi-claude"/>},
    {id:'claude-terminal', label:'Claude (Terminal)', children: <i className="bi bi-terminal"/>},
    {id:'codex-app', label:'ChatGPT (Codex)', children: <i className="bi bi-openai"/>},
    {id:'codex-terminal', label:'ChatGPT (Terminal)',children: <i className="bi bi-terminal"/>}
];

export function McpClaudeGuide({mcpUrl}){

    const [tab,setTab] = useState(0);
    const url = mcpUrl || 'https://api.sga360.co/api/integrations/v1/mcp';
    const current = GUIDE_TABS[tab].id;

    const onKeyDown = (event)=>{
        if(event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const next = (tab + (event.key === 'ArrowRight' ? 1 : -1) + GUIDE_TABS.length) % GUIDE_TABS.length;
        setTab(next);
        event.currentTarget.parentElement.children[next]?.focus();
    };

    return(
        <div className="userGuide">
            <div className="guideTabs" role="tablist" aria-label="Elige dónde conectar SGA360">
                {GUIDE_TABS.map((item,index)=>(
                    <button key={item.id} type="button" role="tab"
                        id={`guide-tab-${item.id}`}
                        aria-selected={index === tab}
                        aria-controls="guide-tab-panel"
                        tabIndex={index === tab ? 0 : -1}
                        className={index === tab ? 'selected' : ''}
                        onClick={()=>setTab(index)}
                        onKeyDown={onKeyDown}>
                        {item.label}
                        {item.children}
                    </button>
                ))}
                <span className="guideTabsIndicator" aria-hidden="true"
                    style={{width:`${100 / GUIDE_TABS.length}%`, transform:`translateX(${tab * 100}%)`}}/>
            </div>

            <div id="guide-tab-panel" role="tabpanel" aria-labelledby={`guide-tab-${current}`} className="guideTabPanel">
                <div className="guideNote">
                    <i className="bi bi-info-circle"/>
                    <b>Se hace una sola vez por computador.</b> La llave no vence: solo deberás repetirlo si generas una nueva conexión.
                </div>

                {current === 'claude-app' && <AppGuide/>}
                {current === 'claude-terminal' && <TerminalGuide url={url}/>}
                {current === 'codex-app' && <CodexAppGuide/>}
                {current === 'codex-terminal' && <CodexGuide url={url}/>}

                <div className="guideNote">
                    <i className="bi bi-info-circle"/>
                    <b>Si dejas de tener acceso:</b> generar una nueva conexión o suspender las credenciales desconecta de inmediato. Para volver a conectar, {current === 'claude-app'
                        ? <>pídele a Claude en una sesión «elimina el servidor MCP sga» y repite los pasos 2 a 4.</>
                        : current === 'claude-terminal'
                            ? <>ejecuta <code>claude mcp remove sga --scope user</code> y repite los pasos 2 y 3.</>
                            : current === 'codex-app'
                                ? <>pídele a Codex «reemplaza el servidor MCP sga de mi config.toml por esta configuración» junto con la nueva configuración.</>
                                : <>reemplaza el bloque <code>[mcp_servers.sga]</code> de <code>~/.codex/config.toml</code> por la nueva configuración.</>}
                </div>
            </div>
        </div>
    )
}
