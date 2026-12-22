import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import './chatAiDropdown.css';

export function ChatAiDropdown({
    label,
    value,
    options = [],
    onChange,
    variant = 'default',
    hint = ''
}){
    const [open, setOpen] = useState(false);
    const [placement, setPlacement] = useState('bottom');
    const rootRef = useRef();
    const triggerRef = useRef();
    const menuRef = useRef();
    const optionRefs = useRef([]);
    const menuId = `chatAiDropdown-${useId().replaceAll(':', '')}`;
    const selectedOption = options.find(option => option.value === value) || options[0];

    useLayoutEffect(() => {
        if (!open) return undefined;

        const updatePlacement = () => {
            const trigger = triggerRef.current;
            const menu = menuRef.current;
            if (!trigger || !menu) return;

            const triggerRect = trigger.getBoundingClientRect();
            const menuHeight = menu.getBoundingClientRect().height;
            let clipTop = 0;
            let clipBottom = window.innerHeight;
            let ancestor = rootRef.current?.parentElement;

            while (ancestor && ancestor !== document.body) {
                const overflowY = window.getComputedStyle(ancestor).overflowY;
                if (['auto', 'scroll', 'hidden', 'clip'].includes(overflowY)) {
                    const bounds = ancestor.getBoundingClientRect();
                    const innerTop = bounds.top + ancestor.clientTop;
                    clipTop = Math.max(clipTop, innerTop);
                    clipBottom = Math.min(clipBottom, innerTop + ancestor.clientHeight);
                }
                ancestor = ancestor.parentElement;
            }

            const gap = 8;
            const spaceAbove = Math.max(0, triggerRect.top - clipTop);
            const spaceBelow = Math.max(0, clipBottom - triggerRect.bottom);
            const fitsAbove = spaceAbove >= menuHeight + gap;
            const fitsBelow = spaceBelow >= menuHeight + gap;

            if (fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove)) {
                setPlacement('bottom');
            } else {
                setPlacement('top');
            }
        };

        updatePlacement();
        window.addEventListener('resize', updatePlacement);
        window.addEventListener('scroll', updatePlacement, true);

        const resizeObserver = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(updatePlacement);
        if (resizeObserver && triggerRef.current && menuRef.current) {
            resizeObserver.observe(triggerRef.current);
            resizeObserver.observe(menuRef.current);
        }

        return () => {
            window.removeEventListener('resize', updatePlacement);
            window.removeEventListener('scroll', updatePlacement, true);
            resizeObserver?.disconnect();
        };
    }, [open, options.length, selectedOption?.value]);

    useEffect(() => {
        if (!open) return undefined;

        const closeOnOutsideClick = event => {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsideClick);
        optionRefs.current[options.findIndex(option => option.value === selectedOption?.value)]?.focus();

        return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
    }, [open, options, selectedOption?.value]);

    const focusOption = index => {
        const count = options.length;
        if (!count) return;
        const nextIndex = (index + count) % count;
        optionRefs.current[nextIndex]?.focus();
    };

    const handleMenuKeyDown = event => {
        const currentIndex = optionRefs.current.indexOf(document.activeElement);
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            triggerRef.current?.focus();
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            focusOption(currentIndex + 1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            focusOption(currentIndex - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusOption(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusOption(options.length - 1);
        }
    };

    const selectOption = option => {
        onChange?.(option.value);
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
    };

    if (!selectedOption) return null;

    return(
        <div className={`chatAiDropdown ${variant === 'compact' ? 'compactChatAiDropdown' : ''} ${variant === 'inline' ? 'inlineChatAiDropdown' : ''}`} ref={rootRef}>
            <span className="chatAiDropdownLabel">{label}</span>
            <button
                ref={triggerRef}
                type="button"
                className="chatAiDropdownTrigger"
                aria-label={`${label}: ${selectedOption.text}${hint ? ` · ${hint}` : ''}`}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={menuId}
                onClick={() => setOpen(current => !current)}
                onKeyDown={event => {
                    if (event.key === 'ArrowDown' && !open) {
                        event.preventDefault();
                        setOpen(true);
                    }
                }}
            >
                <span className="chatAiDropdownSelected">
                    {selectedOption.image
                        ? <img className={`chatAiDropdownImage ${selectedOption.imageVariant === 'logo' ? 'chatAiDropdownLogo' : ''}`} src={selectedOption.image} alt="" aria-hidden="true"/>
                        : selectedOption.icon && <i className={`fa-solid ${selectedOption.icon}`} aria-hidden="true"/>}
                    <span className="chatAiDropdownSelectedCopy">
                        <strong>{selectedOption.text}</strong>
                        {hint && <span className="chatAiDropdownHint">{hint}</span>}
                    </span>
                </span>
                <i className={`fa-solid ${open ? 'fa-chevron-up' : 'fa-chevron-down'} chatAiDropdownChevron`} aria-hidden="true"/>
            </button>

            {open && (
                <div
                    ref={menuRef}
                    id={menuId}
                    className={`chatAiDropdownOptions ${placement === 'top' ? 'chatAiDropdownOptionsTop' : ''}`}
                    role="menu"
                    aria-label={label}
                    onKeyDown={handleMenuKeyDown}
                >
                    {options.map((option, index) => {
                        const isSelected = option.value === selectedOption.value;
                        return (
                            <button
                                ref={node => { optionRefs.current[index] = node; }}
                                key={option.value}
                                type="button"
                                className={`chatAiDropdownOption ${isSelected ? 'selectedChatAiDropdownOption' : ''}`}
                                role="menuitemradio"
                                aria-checked={isSelected}
                                onClick={() => selectOption(option)}
                            >
                                {option.image
                                    ? <img className={`chatAiDropdownImage ${option.imageVariant === 'logo' ? 'chatAiDropdownLogo' : ''}`} src={option.image} alt="" aria-hidden="true"/>
                                    : option.icon && <i className={`fa-solid ${option.icon}`} aria-hidden="true"/>}
                                <span className="chatAiDropdownOptionCopy">
                                    <strong>{option.text}</strong>
                                    {option.description && <small>{option.description}</small>}
                                </span>
                                {isSelected && <i className="fa-solid fa-check chatAiDropdownCheck" aria-hidden="true"/>}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
