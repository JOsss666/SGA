import './TableCashBoxes.css';
import { UserCard } from '../components/UserCard';
import { moneyFormat } from '../../../utils/functions';
import { UniversalTable } from './universalTable';

const columns = [
    { key: 'shift_number', label: 'No. turno' },
    { key: 'name', label: 'Caja', minWidth: '12rem' },
    { key: 'status_label', label: 'Estado' },
    { key: 'responsable', label: 'Responsable', minWidth: '12rem' },
    { key: 'opening_label', label: 'Fecha de apertura', minWidth: '11rem' },
    { key: 'closing_label', label: 'Fecha de cierre', minWidth: '12rem' },
    { key: 'collected_value', label: 'Valor recaudado', minWidth: '10rem' },
    { key: 'initialBalance', label: 'Saldo inicial' },
    { key: 'expectedBalance', label: 'Saldo esperado', minWidth: '10rem' },
    { key: 'actual_balance', label: 'Saldo contado', minWidth: '10rem' },
    { key: 'diference', label: 'Diferencia' },
    { key: 'base', label: 'Base' },
    { key: 'description', label: 'Descripción', minWidth: '14rem' }
];

const renderMoney = ({ value }) => <span>{value == null ? '—' : moneyFormat(value)}</span>;

const renderers = {
    responsable: ({ value, info }) => value ? <UserCard name={value} imgSrc={info.user_img} /> : <span>—</span>,
    collected_value: renderMoney,
    initialBalance: renderMoney,
    expectedBalance: renderMoney,
    actual_balance: renderMoney,
    diference: renderMoney,
    base: renderMoney
};

export function TableCashBoxes({ rows, searchValue, loading, onRowClick }) {
    return (
        <div className="TableCashBoxes sgaTreasury">
            <UniversalTable
                columns={columns}
                results={rows}
                searchValue={searchValue}
                loading={loading}
                height="65vh"
                getRowKey={(row) => row.id}
                rowProps={{ renderers, onRowClick }}
                emptyMessage="No hay cajas para mostrar"
            />
        </div>
    );
}
