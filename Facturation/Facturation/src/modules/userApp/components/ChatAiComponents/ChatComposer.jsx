import { useEffect, useImperativeHandle, useRef } from 'react';
import { AttachmentCard } from './AttachmentCard';
import './ChatComposer.css';

const MAX_HEIGHT_VH = 18;

/**
 * Caja de texto del chat: crece con el contenido, envía con Enter y deja
 * saltos de línea con Shift+Enter. Reemplaza al FormInput genérico, que es de
 * una sola línea y lo usa el resto del módulo.
 */
export function ChatComposer({
    value,
    onChange,
    onSubmit,
    disabled,
    placeholder,
    maxLength,
    inputRef,
    attachments = [],
    onRemoveAttachment,
    onRetryAttachment,
    onPasteFiles,
    canSubmit,
    onKeyDown
}) {
    const textAreaRef = useRef();

    useImperativeHandle(inputRef, () => ({
        focus: () => textAreaRef.current?.focus()
    }));

    // El alto se recalcula en cada cambio: se colapsa a 'auto' para que
    // scrollHeight refleje el contenido real y no el alto anterior.
    useEffect(() => {
        const node = textAreaRef.current;
        if (!node) return;
        node.style.height = 'auto';
        const maxHeight = (window.innerHeight * MAX_HEIGHT_VH) / 100;
        node.style.height = `${Math.min(node.scrollHeight, maxHeight)}px`;
        node.style.overflowY = node.scrollHeight > maxHeight ? 'auto' : 'hidden';
    }, [value]);

    const handleKeyDown = event => {
        if (onKeyDown?.(event)) return;
        if (event.key === 'Backspace' && !value && attachments.length > 0) {
            event.preventDefault();
            onRemoveAttachment?.(attachments[attachments.length - 1].id);
            return;
        }
        if (event.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault();
        // Con canSubmit, el contenedor decide (y avisa si faltan adjuntos por cargar).
        if (disabled || (canSubmit === undefined && !value.trim())) return;
        onSubmit?.();
    };

    // Imágenes o archivos copiados (p. ej. una captura) se adjuntan en lugar de
    // pegar su nombre como texto.
    const handlePaste = event => {
        const files = Array.from(event.clipboardData?.files || []);
        if (!files.length || !onPasteFiles) return;
        event.preventDefault();
        onPasteFiles(files);
    };

    const remaining = maxLength != null ? maxLength - value.length : null;
    const showCounter = remaining != null && remaining <= maxLength * 0.1;
    return (
        <div className="ChatComposer">
            {attachments.length > 0 && (
                <ul className="composerAttachments" aria-label="Archivos adjuntos">
                    {attachments.map(attachment => (
                        <li key={attachment.id}>
                            <AttachmentCard
                                attachment={attachment}
                                onRemove={onRemoveAttachment}
                                onRetry={onRetryAttachment}
                            />
                        </li>
                    ))}
                </ul>
            )}
            <div className="composerInputRow">
                <textarea
                    ref={textAreaRef}
                    rows={1}
                    value={value}
                    disabled={disabled}
                    maxLength={maxLength}
                    placeholder={placeholder}
                    onChange={event => onChange?.(event.target.value)}
                    onKeyDown={handleKeyDown}
                    onPaste={handlePaste}
                    aria-label="Mensaje para el asistente"
                />
            </div>
            {showCounter && (
                <span className={`composerCounter ${remaining <= 0 ? 'composerCounterFull' : ''}`}>
                    {remaining.toLocaleString('es-CO')}
                </span>
            )}
        </div>
    );
}
