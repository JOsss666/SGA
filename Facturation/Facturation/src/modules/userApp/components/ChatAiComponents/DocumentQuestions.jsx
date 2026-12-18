import { useEffect, useRef, useState } from 'react';
import './DocumentQuestions.css';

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
    const firstOptionRef = useRef(null);
    const advanceTimer = useRef(null);

    useEffect(() => () => clearTimeout(advanceTimer.current), []);
    useEffect(() => { if (!done) firstOptionRef.current?.focus({ preventScroll: true }); }, [step, done]);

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
        clearTimeout(advanceTimer.current);
        if (step < questions.length - 1) {
            // Pausa corta para que se vea la opción marcada antes de avanzar.
            advanceTimer.current = setTimeout(() => setStep(current => current + 1), 220);
        } else {
            submit(answers);
        }
    };

    const handleKeyDown = (event, question) => {
        const index = Number(event.key) - 1;
        if (Number.isInteger(index) && index >= 0 && index < question.options.length) {
            event.preventDefault();
            choose(question, question.options[index]);
        }
    };

    const labelOf = (question) => question.options.find(option => option.value === selected[question.field])?.label;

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

    const question = questions[step];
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
                            <button type="button" className="documentQuestionBack" onClick={() => setStep(current => current - 1)} disabled={sending} aria-label="Pregunta anterior">
                                <i className="fa-solid fa-chevron-left"/>
                            </button>
                        )}
                        <span>{step + 1} de {questions.length}</span>
                    </div>
                )}
            </header>
            <ul className="documentQuestionOptions" role="radiogroup" aria-label={question.label}>
                {question.options.map((option, index) => {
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
