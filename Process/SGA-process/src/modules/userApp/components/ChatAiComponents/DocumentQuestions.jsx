import { useEffect, useRef, useState } from 'react';
import { useAppInfo } from '../../../../context/context';
import { searchDocumentThirdParties } from '../../../../services/aiPromptService';
import './DocumentQuestions.css';

const normalizeOptionText = value => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Preguntas pendientes de un documento, una a la vez (como el asistente de
 * Claude): al elegir una opción se pasa a la siguiente y, al contestar la última,
 * el documento continúa solo. Las opciones las calcula el servidor con datos de
 * la compañía y del rol; no hay texto libre.
 */
export function DocumentQuestions({ item, onSubmit }) {
    const questions = item.questions || [];
    const [step, setStep] = useState(0);
    const [selected, setSelected] = useState({});
    const [sending, setSending] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [searchResult, setSearchResult] = useState(null);
    const [selectedLabels, setSelectedLabels] = useState({});
    const { appInfo } = useAppInfo();
    const firstOptionRef = useRef(null);
    const advanceTimer = useRef(null);
    const question = questions[step];
    const term = search.trim();
    const remoteSearch = question?.searchable && term.length >= 2;
    const searchKey = `${appInfo.company_id}:${question?.field}:${term}`;

    useEffect(() => () => clearTimeout(advanceTimer.current), []);
    useEffect(() => { if (!done) firstOptionRef.current?.focus({ preventScroll: true }); }, [step, done]);
    useEffect(() => {
        if (!remoteSearch) return undefined;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const options = await searchDocumentThirdParties({
                    query: term, companyId: appInfo.company_id, signal: controller.signal
                });
                if (!controller.signal.aborted) setSearchResult({ key: searchKey, options });
            } catch (failure) {
                if (!controller.signal.aborted) setSearchResult({ key: searchKey, error: failure.message || 'No se pudo buscar.' });
            }
        }, 300);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [remoteSearch, term, searchKey, appInfo.company_id]);

    const activeSearch = remoteSearch && searchResult?.key === searchKey ? searchResult : null;
    const options = remoteSearch ? (activeSearch?.options || [])
        : (question?.options || []).filter(option => !term || normalizeOptionText(
            `${option.label} ${option.description || ''}`
        ).includes(normalizeOptionText(term)));

    const submit = async (answers) => {
        setSending(true);
        setError('');
        try {
            await onSubmit(item, answers);
            setDone(true);
        } catch (failure) {
            setError(failure?.message || 'No se pudo continuar. Inténtalo de nuevo.');
        } finally {
            setSending(false);
        }
    };

    const choose = (question, option) => {
        if (sending || done) return;
        const answers = { ...selected, [question.field]: option.value };
        setSelected(answers);
        setSelectedLabels(previous => ({ ...previous, [question.field]: option.label }));
        clearTimeout(advanceTimer.current);
        if (step < questions.length - 1) {
            // Pausa corta para que se vea la opción marcada antes de avanzar.
            advanceTimer.current = setTimeout(() => {
                setSearch('');
                setSearchResult(null);
                setStep(current => current + 1);
            }, 220);
        } else {
            submit(answers);
        }
    };

    const handleKeyDown = (event, question) => {
        if (event.target.tagName === 'INPUT' || !/^[1-9]$/.test(event.key)) return;
        const index = Number(event.key) - 1;
        if (index >= 0 && index < options.length) {
            event.preventDefault();
            choose(question, options[index]);
        }
    };

    const labelOf = question => selectedLabels[question.field]
        || question.options.find(option => option.value === selected[question.field])?.label;

    if (done) {
        return (
            <section className="DocumentQuestions DocumentQuestionsDone" aria-label="Respuestas enviadas">
                <ul>
                    {questions.map(question => (
                        <li key={question.field}>
                            <i className="fa-solid fa-check"/>
                            <span className="doneQuestion">{question.label}</span>
                            <strong>{labelOf(question)}</strong>
                        </li>
                    ))}
                </ul>
            </section>
        );
    }

    if (!question) return null;

    return (
        <section
            className="DocumentQuestions"
            aria-label={`Pregunta ${step + 1} de ${questions.length} sobre ${item.source_file || 'el documento'}`}
            onKeyDown={event => handleKeyDown(event, question)}
        >
            <header className="documentQuestionHeader">
                <h3>{question.label}</h3>
                {questions.length > 1 && (
                    <div className="documentQuestionStep">
                        {step > 0 && (
                            <button type="button" className="documentQuestionBack" onClick={() => {
                                setSearch('');
                                setSearchResult(null);
                                setStep(current => current - 1);
                            }} disabled={sending} aria-label="Pregunta anterior">
                                <i className="fa-solid fa-chevron-left"/>
                            </button>
                        )}
                        <span>{step + 1} de {questions.length}</span>
                    </div>
                )}
            </header>
            {(question.searchable || question.options.length > 8) && (
                <label className="documentQuestionSearch">
                    {question.searchable ? 'Buscar por nombre o identificación' : 'Buscar entre las opciones'}
                    <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                        disabled={sending} />
                </label>
            )}
            {question.optionsNote && <p className="documentQuestionNote">
                <i className="bi bi-info-circle-fill"/>
                {question.optionsNote}
            </p>}
            {remoteSearch && !activeSearch && <p className="documentQuestionStatus" role="status">Buscando terceros…</p>}
            {activeSearch?.error && <p className="documentQuestionError" role="alert">{activeSearch.error}</p>}
            {!options.length && !activeSearch?.error && (!remoteSearch || activeSearch) && (
                <p className="documentQuestionStatus" role="status">
                    {question.searchable ? 'Busca por nombre o identificación para encontrar otro tercero.' : 'No hay opciones que coincidan con la búsqueda.'}
                </p>
            )}
            <ul className={`documentQuestionOptions ${options.length > 8 ? 'documentQuestionOptionsScrollable' : ''}`} role="radiogroup" aria-label={question.label}>
                {options.map((option, index) => {
                    const isSelected = selected[question.field] === option.value;
                    return (
                        <li key={option.value}>
                            <button
                                ref={index === 0 ? firstOptionRef : null}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                className={isSelected ? 'selected' : ''}
                                disabled={sending}
                                onClick={() => choose(question, option)}
                            >
                                <span className="optionNumber">{index + 1}</span>
                                <span className="optionText">
                                    <span className="optionLabel">{option.label}</span>
                                    {option.description && <span className="optionDescription">{option.description}</span>}
                                </span>
                                {isSelected && <i className="fa-solid fa-check optionCheck"/>}
                            </button>
                        </li>
                    );
                })}
            </ul>
            {sending && <p className="documentQuestionStatus" role="status"><i className="fa-solid fa-spinner fa-spin"/>Preparando el documento…</p>}
            {error && <p className="documentQuestionError" role="alert">{error}</p>}
        </section>
    );
}
