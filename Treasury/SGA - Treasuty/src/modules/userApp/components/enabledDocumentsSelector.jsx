import { SearchinList } from "./SearchInList";
import "./enabledDocumentsSelector.css";

export function EnabledDocumentsSelector({ title, options, value, onChange, disabled }) {
    const availableOptions = options.filter((option) => !value.includes(option.value));

    function addDocument(document) {
        if (disabled || !availableOptions.some((option) => option.value === document)) return;
        onChange([...value, document]);
    }

    function removeDocument(document) {
        onChange(value.filter((item) => item !== document));
    }

    return (
        <div className="enabledDocumentsSelector">
            <SearchinList
                title={title}
                placeHolder="Añadir documento"
                disabledPlaceholder="Todos los documentos agregados"
                list={availableOptions}
                value=""
                action={addDocument}
                disabled={disabled || availableOptions.length === 0}
            />
            {value.length > 0 && (
                <ul className="enabledDocumentsList">
                    {value.map((document) => {
                        const label = options.find((option) => option.value === document)?.text ?? document;

                        return (
                            <li className="enabledDocumentRow" key={document}>
                                <span>{label}</span>
                                <button
                                    type="button"
                                    aria-label={`Eliminar ${label}`}
                                    title={`Eliminar ${label}`}
                                    onClick={() => removeDocument(document)}
                                    disabled={disabled}
                                >
                                    <i className="fa-solid fa-trash-can" aria-hidden="true" />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
