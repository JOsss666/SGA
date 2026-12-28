import { chatObjectItems, displayChatValue } from './chatComponentValues';
import './dataTable.css';

export function DataTable({ title = 'Datos', columns = [], rows = [] }) {
    const keys = new Set();
    const headers = chatObjectItems(columns, 12).filter(column => {
        if (typeof column.key !== 'string' || keys.has(column.key)) return false;
        keys.add(column.key);
        return true;
    });
    const records = Array.isArray(rows) ? rows.slice(0, 50) : [];
    if (!headers.length) return null;

    return (
        <section className="dataTable" aria-label={title}>
            <strong>{title}</strong>
            {records.length ? (
                <div className="dataTableScroll" tabIndex={0} role="region" aria-label={`Tabla: ${title}`}>
                    <table>
                        <thead>
                            <tr>{headers.map(column => <th key={column.key} scope="col">{displayChatValue(column.label)}</th>)}</tr>
                        </thead>
                        <tbody>
                            {records.map((row, index) => (
                                <tr key={index}>
                                    {headers.map(column => <td key={column.key}>{displayChatValue(row?.[column.key])}</td>)}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <p className="dataTableEmpty">No hay registros para mostrar.</p>}
        </section>
    );
}
