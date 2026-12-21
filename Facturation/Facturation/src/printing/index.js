import { clientOrder } from './clientOrder.js';
import { cashReceipt } from './cashReceipt.js';

const templates = new Map([
    ['cashReceipt', cashReceipt],
    ['clientOrderV1', data => clientOrder(data, 'v1')],
    ['clientOrderV2', data => clientOrder(data, 'v2')]
]);

export async function renderTemplate({ template, data }) {
    const render = templates.get(template);
    if (!render) throw new Error('Plantilla de impresión desconocida');
    if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new Error('Datos de impresión inválidos');
    return render(data);
}

export async function printTemplate(template, data) {
    if (!window.require) return alert("Esta función solo está disponible en la App de Escritorio.");
    const { ipcRenderer } = window.require('electron');
    const html = await renderTemplate({ template, data });
    try {
        return await ipcRenderer.invoke('print-html', html);
    } catch (error) {
        // Compatibilidad con instalaciones sin confirmación. Nunca repetir un trabajo rechazado.
        if (!error.message.includes("No handler registered for 'print-html'")) throw error;
        ipcRenderer.send('print-receipt', html);
    }
}
