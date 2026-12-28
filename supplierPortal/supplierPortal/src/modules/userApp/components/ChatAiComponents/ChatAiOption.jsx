import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './ChatAiOption.css';

const validOptions = value => Array.isArray(value)
    ? value.filter(option => option && typeof option === 'object')
    : [];

const optionText = option => option.text ?? option.label ?? '';

const renderIcon = icon => {
    if (typeof icon === 'string' && /^(?:fa-solid|fa-regular|fa-brands|bi)(?:\s+(?:fa|bi)-[a-z0-9-]+)+$/.test(icon)) {
        return <i className={icon} aria-hidden="true"/>;
    }
    return icon;
};

/**
 * options admite el mismo formato que MoreOptions, con text, icon y action.
 * Para datos JSON se puede usar value junto con onSelect. También admite
 * disabled, danger, shortcut, separator y options para submenús.
 */
export function ChatAiOption({
    children,
    label,
    action,
    active,
    expanded,
    disabled = false,
    options = [],
    onSelect,
    triggerOnly = false,
    triggerIcon = 'fa-solid fa-ellipsis'
}) {
    const [open, setOpen] = useState(false);
    const [path, setPath] = useState([]);
    const [position, setPosition] = useState(null);
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);
    const focusTarget = useRef('first');
    const menuId = useId();
    const rootOptions = validOptions(options);
    const hasOptions = rootOptions.some(option => !option.separator);
    const visible = open && hasOptions && !disabled;

    let menuOptions = rootOptions;
    let parentOption;
    for (const index of path) {
        parentOption = menuOptions[index];
        menuOptions = validOptions(parentOption?.options);
    }

    const closeMenu = useCallback((restoreFocus = false) => {
        setOpen(false);
        setPath([]);
        setPosition(null);
        if (restoreFocus) triggerRef.current?.focus();
    }, []);

    const openMenu = (target = 'first') => {
        if (disabled || !hasOptions) return;
        focusTarget.current = target;
        setPath([]);
        setPosition(null);
        setOpen(true);
    };

    useEffect(() => {
        if (!visible) return undefined;
        const outside = event => {
            if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) closeMenu();
        };
        const onScroll = event => {
            if (event.target === window || !menuRef.current?.contains(event.target)) closeMenu();
        };
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('focusin', outside);
        window.addEventListener('scroll', onScroll, true);
        return () => {
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('focusin', outside);
            window.removeEventListener('scroll', onScroll, true);
        };
    }, [visible, closeMenu]);

    useEffect(() => {
        if (open && (disabled || !hasOptions)) closeMenu();
    }, [open, disabled, hasOptions, closeMenu]);

    useLayoutEffect(() => {
        if (!visible) return undefined;
        const placeMenu = () => {
            const anchor = triggerRef.current?.getBoundingClientRect();
            const menu = menuRef.current;
            if (!anchor || !menu) return;
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const margin = viewportHeight * .01;
            const gap = viewportHeight * .6 / 100;
            const above = Math.max(0, anchor.top - margin - gap);
            const below = Math.max(0, viewportHeight - anchor.bottom - margin - gap);
            const desiredHeight = Math.min(menu.scrollHeight + menu.offsetHeight - menu.clientHeight, viewportHeight * .65);
            const showAbove = above >= desiredHeight || above > below;
            const maxHeight = Math.min(viewportHeight * .65, showAbove ? above : below);
            const height = Math.min(desiredHeight, maxHeight);
            const width = menu.getBoundingClientRect().width;
            const left = Math.max(margin, Math.min(anchor.right - width, viewportWidth - width - margin));
            const top = Math.max(margin, showAbove ? anchor.top - gap - height : anchor.bottom + gap);
            const next = {
                left: `${left / viewportWidth * 100}vw`,
                top: `${top / viewportHeight * 100}vh`,
                maxHeight: `${maxHeight / viewportHeight * 100}vh`
            };
            setPosition(previous => previous && previous.left === next.left && previous.top === next.top
                && previous.maxHeight === next.maxHeight ? previous : next);
        };
        placeMenu();
        window.addEventListener('resize', placeMenu);
        return () => window.removeEventListener('resize', placeMenu);
    }, [visible, path]);

    useLayoutEffect(() => {
        if (!visible || !position) return undefined;
        const frame = window.requestAnimationFrame(() => {
            const buttons = menuRef.current?.querySelectorAll('button:not(:disabled)');
            if (!buttons?.length) {
                menuRef.current?.focus();
                return;
            }
            const target = focusTarget.current === 'last' ? buttons[buttons.length - 1] : buttons[0];
            target.focus();
            focusTarget.current = 'first';
        });
        return () => window.cancelAnimationFrame(frame);
        // La posición inicial debe estar calculada antes de enfocar el menú.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible, Boolean(position), path]);

    const goBack = () => {
        focusTarget.current = 'first';
        setPath(current => current.slice(0, -1));
    };

    const chooseOption = (option, index) => {
        if (disabled || option.disabled || option.separator) return;
        const nested = validOptions(option.options);
        if (nested.length) {
            focusTarget.current = 'first';
            setPath(current => [...current, index]);
            return;
        }
        if (typeof option.action !== 'function' && typeof onSelect !== 'function') return;
        closeMenu(true);
        if (typeof option.action === 'function') option.action();
        else onSelect(option);
    };

    const handleMenuKeys = event => {
        const buttons = Array.from(menuRef.current?.querySelectorAll('button:not(:disabled)') || []);
        const current = buttons.indexOf(document.activeElement);
        if (event.key === 'Escape' || event.key === 'ArrowLeft') {
            if (event.key === 'ArrowLeft' && !path.length) return;
            event.preventDefault();
            event.stopPropagation();
            if (path.length) goBack();
            else closeMenu(true);
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && buttons.length) {
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
                : event.key === 'ArrowDown' ? (current + 1) % buttons.length
                    : (current <= 0 ? buttons.length - 1 : current - 1);
            buttons[next].focus();
        } else if (event.key === 'ArrowRight') {
            const index = Number(document.activeElement?.dataset.optionIndex);
            if (Number.isInteger(index) && validOptions(menuOptions[index]?.options).length) {
                event.preventDefault();
                chooseOption(menuOptions[index], index);
            }
        } else if (event.key === 'Tab') {
            closeMenu(true);
        } else if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
            const index = menuOptions.findIndex(option => !option.disabled && !option.separator
                && typeof option.shortcut === 'string' && option.shortcut.toLowerCase() === event.key.toLowerCase());
            if (index >= 0) {
                event.preventDefault();
                chooseOption(menuOptions[index], index);
            }
        }
    };

    return (
        <div ref={rootRef} className={`ChatAiOption ${active ? 'activeChatAiOption' : ''} ${disabled ? 'disabledChatAiOption' : ''} ${triggerOnly ? 'triggerOnlyChatAiOption' : ''}`}>
            {!triggerOnly && <button
                type="button"
                className="ChatAiOptionMain"
                onClick={() => { if (visible) closeMenu(); action?.(); }}
                disabled={disabled}
                aria-pressed={active === undefined ? undefined : active}
                aria-expanded={expanded}
                title={typeof label === 'string' ? label : undefined}
            >
                {children}
                <span className="ChatAiOptionLabel">{label}</span>
            </button>}
            {hasOptions && (
                <button
                    ref={triggerRef}
                    type="button"
                    className="ChatAiOptionTrigger"
                    disabled={disabled}
                    aria-label={`Más opciones${typeof label === 'string' ? ` de ${label}` : ''}`}
                    aria-haspopup="menu"
                    aria-expanded={visible}
                    aria-controls={visible ? menuId : undefined}
                    onClick={() => visible ? closeMenu(true) : openMenu()}
                    onKeyDown={event => {
                        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            openMenu(event.key === 'ArrowUp' ? 'last' : 'first');
                        } else if (event.key === 'Escape' && visible) {
                            event.preventDefault();
                            event.stopPropagation();
                            closeMenu(true);
                        }
                    }}
                >
                    <i className={triggerIcon} aria-hidden="true"/>
                </button>
            )}
            {visible && typeof document !== 'undefined' && createPortal(
                <div
                    ref={menuRef}
                    id={menuId}
                    className="ChatAiOptionMenu"
                    role="menu"
                    tabIndex={-1}
                    aria-label={parentOption ? String(optionText(parentOption)) : 'Más opciones'}
                    style={{ ...position, visibility: position ? 'visible' : 'hidden' }}
                    onKeyDown={handleMenuKeys}
                >
                    {path.length > 0 && (
                        <button type="button" role="menuitem" tabIndex={-1} className="ChatAiOptionMenuBack" onClick={goBack}>
                            <i className="fa-solid fa-chevron-left" aria-hidden="true"/> Volver
                        </button>
                    )}
                    {menuOptions.map((option, index) => {
                        if (option.separator) return <div key={index} className="ChatAiOptionMenuSeparator" role="separator"/>;
                        const nested = validOptions(option.options).length > 0;
                        const unavailable = option.disabled || (!nested && typeof option.action !== 'function' && typeof onSelect !== 'function');
                        return (
                            <button
                                key={index}
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                data-option-index={index}
                                className={`ChatAiOptionMenuItem ${option.danger ? 'ChatAiOptionMenuDanger' : ''}`}
                                disabled={Boolean(unavailable)}
                                aria-haspopup={nested ? 'menu' : undefined}
                                onClick={() => chooseOption(option, index)}
                            >
                                {option.icon && <span className="ChatAiOptionMenuIcon">{renderIcon(option.icon)}</span>}
                                <span className="ChatAiOptionMenuLabel">{optionText(option)}</span>
                                {nested ? <i className="fa-solid fa-chevron-right ChatAiOptionMenuArrow" aria-hidden="true"/>
                                    : option.shortcut && <span className="ChatAiOptionMenuShortcut">{option.shortcut}</span>}
                            </button>
                        );
                    })}
                </div>,
                document.body
            )}
        </div>
    );
}
