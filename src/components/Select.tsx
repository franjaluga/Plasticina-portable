import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { SelectOption } from './types';
import { Icon } from './Icon';
import { useFloatingPanel } from './useFloatingPanel';

const TRIGGER_CLASS = 'w-full text-xs border border-slate-300 rounded-lg shadow-sm px-3 py-2 bg-white transition';
const openSelects = new Set<() => void>();

interface NormalizedOption {
  value: string;
  label: string;
}

export interface SelectProps {
  name?: string;
  options?: readonly SelectOption[];
  value?: string | number | null;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  onValueChange: (value: string) => void;
}

export function Select({
  name = '',
  options = [],
  value = null,
  required = true,
  disabled = false,
  placeholder = 'Seleccione una opción',
  className = '',
  onValueChange,
}: SelectProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hiddenRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { style: menuStyle, placement } = useFloatingPanel({
    open,
    anchorRef: triggerRef,
    minWidth: 160,
    maxHeight: 320,
  });

  const items = useMemo<NormalizedOption[]>(
    () => options.map((item) => ({
      value: item.value === null || item.value === undefined ? '' : String(item.value),
      label: item.label === null || item.label === undefined ? '' : String(item.label),
    })),
    [options],
  );
  const selectedValue = value === null || value === undefined ? '' : String(value);
  const selectedLabel = items.find((item) => item.value === selectedValue)?.label ?? placeholder;

  const hide = useCallback(() => {
    setOpen(false);
    setActive(-1);
  }, []);

  useEffect(() => {
    openSelects.add(hide);
    return () => {
      openSelects.delete(hide);
    };
  }, [hide]);

  useEffect(() => {
    const input = hiddenRef.current;
    if (!input) return;
    input.setCustomValidity(required && !selectedValue ? 'Seleccione una opción válida.' : '');
  }, [required, selectedValue]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (rootRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      hide();
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [open, hide]);

  useEffect(() => {
    if (!open || active < 0) return;
    const option = menuRef.current?.querySelectorAll('[role="option"]')[active];
    if (option && typeof option.scrollIntoView === 'function') {
      option.scrollIntoView({ block: 'nearest' });
    }
  }, [open, active]);

  useEffect(() => {
    if (disabled) hide();
  }, [disabled, hide]);

  const show = useCallback(() => {
    if (disabled) return;
    openSelects.forEach((hideOther) => {
      if (hideOther !== hide) hideOther();
    });
    setOpen(true);
    setActive(items.findIndex((item) => item.value === selectedValue));
  }, [disabled, hide, items, selectedValue]);

  const commit = useCallback((index: number) => {
    const item = items[index];
    if (!item) return;
    onValueChange(item.value);
    hide();
    triggerRef.current?.focus({ preventScroll: true });
  }, [items, onValueChange, hide]);

  const onTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (disabled) return;
    if (open) hide(); else show();
    triggerRef.current?.focus({ preventScroll: true });
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      hide();
      return;
    }
    if (!open) {
      show();
      return;
    }
    const last = items.length - 1;
    if (event.key === 'ArrowDown') setActive((current) => Math.min(current + 1, last));
    if (event.key === 'ArrowUp') setActive((current) => Math.max(current - 1, 0));
    if (event.key === 'Home') setActive(0);
    if (event.key === 'End') setActive(last);
    if (event.key === 'Enter' || event.key === ' ') {
      if (active >= 0) commit(active); else hide();
    }
  };

  const onTriggerFocusout = (event: ReactFocusEvent<HTMLButtonElement>) => {
    const related = event.relatedTarget as Node | null;
    if (related && menuRef.current?.contains(related)) return;
    hide();
  };

  const onOptionMouseDown = (event: ReactMouseEvent<HTMLLIElement>, index: number) => {
    event.preventDefault();
    commit(index);
  };

  return (
    <div
      ref={rootRef}
      className={`ui-select relative${disabled ? ' is-disabled' : ''}`}
      data-ui-select=""
      data-name={name}
      data-value={selectedValue}
      data-required={required ? 'true' : undefined}
      data-disabled={disabled ? 'true' : undefined}
    >
      <input
        ref={hiddenRef}
        type="text"
        className="ui-select-value"
        name={name}
        value={selectedValue}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        readOnly
      />
      <button
        ref={triggerRef}
        type="button"
        className={`ui-select-trigger ${className || TRIGGER_CLASS}`.trim()}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-activedescendant={open && active >= 0 ? `${menuId}-option-${active}` : undefined}
        disabled={disabled}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
        onBlur={onTriggerFocusout}
      >
        <span className="ui-select-label truncate" title={selectedLabel}>{selectedLabel}</span>
        <Icon name="chevron-down" className="ui-select-arrow" />
      </button>
      {open && createPortal(
        <ul
          ref={menuRef}
          id={menuId}
          className="ui-select-menu"
          style={menuStyle}
          data-placement={placement}
          role="listbox"
        >
          {items.map((item, index) => (
            <li
              key={`${item.value}-${index}`}
              id={`${menuId}-option-${index}`}
              className={`ui-select-option${active === index ? ' ui-select-option-active' : ''}`}
              role="option"
              aria-selected={active === index}
              data-value={item.value}
              tabIndex={-1}
              onMouseDown={(event) => onOptionMouseDown(event, index)}
              onMouseEnter={() => {
                if (!disabled) setActive(index);
              }}
            >
              {item.label}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
