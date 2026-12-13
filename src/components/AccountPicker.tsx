import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  ChangeEvent,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { AccountOption, ClassNameProps } from './types';
import { useFloatingPanel } from './useFloatingPanel';

const DEFAULT_INPUT_CLASS = 'w-full text-xs border border-gray-300 rounded-lg px-3 py-2 bg-white shadow-sm';
const openPickers = new Set<() => void>();

interface Suggestion {
  account: AccountOption;
  code: string;
  name: string;
}

interface ResolveResult {
  account: AccountOption | null;
  ambiguous: boolean;
  matches: AccountOption[];
}

interface NormalizeResult {
  valid: boolean;
  empty?: boolean;
  ambiguous?: boolean;
}

type LabelState = 'valid' | 'empty' | 'invalid';

export interface AccountPickerProps extends ClassNameProps {
  name?: string;
  value?: string;
  accounts?: readonly AccountOption[];
  ownerId?: number | string | null;
  required?: boolean;
  codeOnly?: boolean;
  placeholder?: string;
  className?: string;
  onValueChange: (value: string) => void;
  onError?: (message: string) => void;
}

function normalizeText(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function accountSource(accounts: readonly AccountOption[]): AccountOption[] {
  const seen = new Set<string>();
  return accounts.filter((account) => {
    if (!account || account.code === undefined || account.code === null) return false;
    const code = String(account.code);
    if (seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

export function AccountPicker({
  name = '',
  value = '',
  accounts = [],
  ownerId = null,
  required = true,
  codeOnly = false,
  placeholder = 'Código o nombre',
  className = '',
  onValueChange,
  onError,
}: AccountPickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const hiddenRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelId = useId();
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [panelOpen, setPanelOpen] = useState(false);
  const { style: panelStyle, placement } = useFloatingPanel({
    open: panelOpen && !codeOnly,
    anchorRef: inputRef,
    minWidth: 288,
  });

  const source = useMemo(() => {
    const owned = ownerId === null || ownerId === undefined || ownerId === ''
      ? accounts
      : accounts.filter((account) =>
        account.ownerId === undefined ||
        account.ownerId === null ||
        String(account.ownerId) === String(ownerId),
      );
    return accountSource(owned);
  }, [accounts, ownerId]);

  const searchAccounts = useCallback((term: string, limit: number): AccountOption[] => {
    const needle = normalizeText(term);
    const matches = source.filter((account) =>
      !needle ||
      normalizeText(account.code).includes(needle) ||
      normalizeText(account.name).includes(needle),
    );
    return limit ? matches.slice(0, Math.max(1, limit)) : matches;
  }, [source]);

  const resolveAccount = useCallback((raw: string): ResolveResult => {
    const term = normalizeText(raw);
    if (!term) return { account: null, ambiguous: false, matches: [] };
    const exactCode = source.find((item) => normalizeText(item.code) === term);
    if (exactCode) return { account: exactCode, ambiguous: false, matches: [exactCode] };
    const exactNames = source.filter((item) => normalizeText(item.name) === term);
    if (exactNames.length === 1) return { account: exactNames[0], ambiguous: false, matches: exactNames };
    if (exactNames.length > 1) return { account: null, ambiguous: true, matches: exactNames };
    const matches = searchAccounts(term, 0);
    if (matches.length === 1) return { account: matches[0], ambiguous: false, matches };
    return { account: null, ambiguous: matches.length > 1, matches };
  }, [source, searchAccounts]);

  const labelInfo = useMemo<{ text: string; state: LabelState }>(() => {
    const result = resolveAccount(text);
    if (result.account) return { text: String(result.account.name || ''), state: 'valid' };
    if (!String(text || '').trim()) return { text: 'Seleccione o escriba cuenta', state: 'empty' };
    return {
      text: result.ambiguous ? 'Cuenta ambigua' : 'Cuenta no encontrada',
      state: 'invalid',
    };
  }, [text, resolveAccount]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setPanelOpen(false);
    setActive(-1);
  }, [clearTimer]);

  useEffect(() => {
    openPickers.add(hide);
    return () => {
      openPickers.delete(hide);
    };
  }, [hide]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    const next = value === null || value === undefined ? '' : String(value);
    setText(next);
    const input = inputRef.current;
    if (input && input.value !== next) input.value = next;
    const hidden = hiddenRef.current;
    if (hidden && hidden.value !== next) hidden.value = next;
  }, [value]);

  const renderSuggestions = useCallback((term?: string): Suggestion[] => {
    if (codeOnly) return [];
    const sourceText = term ?? inputRef.current?.value ?? text;
    const next = searchAccounts(sourceText, 12).map((account) => ({
      account,
      code: String(account.code ?? ''),
      name: String(account.name || ''),
    }));
    setSuggestions(next);
    setActive(-1);
    openPickers.forEach((hideOther) => {
      if (hideOther !== hide) hideOther();
    });
    setPanelOpen(true);
    return next;
  }, [codeOnly, text, searchAccounts, hide]);

  const scheduleRender = useCallback((term?: string) => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      renderSuggestions(term);
    }, 60);
  }, [clearTimer, renderSuggestions]);

  const select = useCallback((index: number) => {
    const suggestion = suggestions[index];
    if (!suggestion) return;
    const code = suggestion.code;
    setText(code);
    const input = inputRef.current;
    if (input) {
      input.value = code;
      input.setCustomValidity('');
    }
    const hidden = hiddenRef.current;
    if (hidden) hidden.value = code;
    hide();
    onValueChange(code);
  }, [suggestions, hide, onValueChange]);

  const normalize = useCallback((options?: { showSuggestions?: boolean; reportError?: boolean }): NormalizeResult => {
    const input = inputRef.current;
    if (!input) return { valid: false, empty: true };
    const showSuggestions = options?.showSuggestions !== false;
    const reportError = options?.reportError === true;
    const raw = String(input.value || '').trim();
    if (!raw) {
      input.setCustomValidity('');
      const hidden = hiddenRef.current;
      if (hidden) hidden.value = '';
      setText('');
      onValueChange('');
      hide();
      return { valid: false, empty: true };
    }
    const result = resolveAccount(raw);
    if (result.account) {
      const code = String(result.account.code ?? '');
      input.value = code;
      input.setCustomValidity('');
      const hidden = hiddenRef.current;
      if (hidden) hidden.value = code;
      setText(code);
      hide();
      onValueChange(code);
      return { valid: true };
    }
    const message = result.ambiguous
      ? `La cuenta "${raw}" es ambigua; seleccione una coincidencia de la lista.`
      : `No existe una cuenta contable que coincida con "${raw}".`;
    input.setCustomValidity(message);
    if (showSuggestions) renderSuggestions(raw);
    else hide();
    if (reportError) onError?.(message);
    return { valid: false, ambiguous: result.ambiguous };
  }, [resolveAccount, hide, onValueChange, renderSuggestions, onError]);

  useEffect(() => {
    const form = rootRef.current?.closest('form');
    if (!form) return;
    const handler = (event: Event) => {
      const result = normalize({ showSuggestions: true, reportError: true });
      if (!result.valid && !result.empty) event.preventDefault();
    };
    form.addEventListener('submit', handler, true);
    return () => form.removeEventListener('submit', handler, true);
  }, [normalize]);

  useEffect(() => {
    const handler = (event: PointerEvent) => {
      clearTimer();
      const target = event.target as Node | null;
      if (!target) return;
      if (target === inputRef.current || target === panelRef.current || panelRef.current?.contains(target)) return;
      hide();
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [clearTimer, hide]);

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    input.setCustomValidity('');
    const next = input.value;
    setText(next);
    const hidden = hiddenRef.current;
    if (hidden) hidden.value = next;
    onValueChange(next);
    if (codeOnly) hide(); else scheduleRender(next);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (codeOnly && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      let list = suggestions;
      if (!list.length || !panelOpen) {
        list = renderSuggestions(event.currentTarget.value);
        if (!list.length) return;
        setActive(0);
        return;
      }
      setActive((current) =>
        event.key === 'ArrowDown'
          ? Math.min(current + 1, list.length - 1)
          : Math.max(current - 1, 0),
      );
      return;
    }
    if (event.key === 'Enter' && active >= 0 && suggestions[active]) {
      event.preventDefault();
      select(active);
      return;
    }
    if (event.key === 'Enter') {
      const input = inputRef.current;
      const result = resolveAccount(input ? input.value : text);
      if (result.account) {
        event.preventDefault();
        const index = suggestions.findIndex((item) => item.account === result.account);
        if (index >= 0) {
          select(index);
          return;
        }
        const code = String(result.account.code ?? '');
        const current = input ? input.value : text;
        if (current !== code) {
          if (input) {
            input.value = code;
            input.setCustomValidity('');
          }
          const hidden = hiddenRef.current;
          if (hidden) hidden.value = code;
          setText(code);
          onValueChange(code);
          hide();
        }
      }
      return;
    }
    if (event.key === 'Escape') hide();
  };

  const handleFocus = () => {
    if (!codeOnly) renderSuggestions(inputRef.current?.value ?? text);
  };

  const handleFocusout = (event: ReactFocusEvent<HTMLInputElement>) => {
    const related = event.relatedTarget as Node | null;
    if (related && panelRef.current?.contains(related)) return;
    normalize({ showSuggestions: false, reportError: false });
  };

  const handleSuggestionMouseDown = (event: ReactMouseEvent<HTMLButtonElement>, index: number) => {
    event.preventDefault();
    select(index);
  };

  const labelClass = labelInfo.state === 'valid'
    ? 'account-name-label truncate text-xs text-slate-600 font-medium'
    : 'account-name-label truncate text-xs text-gray-400 italic';

  return (
    <div ref={rootRef} className={`account-search-wrap flex items-center gap-2 ${className}`.trim()}>
      <div className="account-search-field relative min-w-0 flex-1">
        <input
          ref={inputRef}
          type="text"
          data-account-search=""
          data-account-picker=""
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={!codeOnly && panelOpen}
          aria-controls={codeOnly ? undefined : panelId}
          value={text}
          placeholder={placeholder}
          className={`${DEFAULT_INPUT_CLASS} ${className}`.trim()}
          autoComplete="off"
          required={required}
          onChange={handleInput}
          onFocus={handleFocus}
          onMouseDown={() => { if (!codeOnly && !panelOpen) renderSuggestions(inputRef.current?.value ?? text); }}
          onKeyDown={handleKeyDown}
          onBlur={handleFocusout}
        />
        <input ref={hiddenRef} type="hidden" name={name} value={text} readOnly />
        {!codeOnly && panelOpen && createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="account-suggestions"
            style={panelStyle}
            data-placement={placement}
            role="listbox"
          >
            {suggestions.length === 0 ? (
              <div className="account-suggestion-empty">Sin coincidencias</div>
            ) : (
              suggestions.map((suggestion, index) => (
                <button
                  key={`${suggestion.code}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={active === index}
                  className={`account-suggestion${active === index ? ' account-suggestion-active' : ''}`}
                  data-index={index}
                  data-code={suggestion.code}
                  onMouseDown={(event) => handleSuggestionMouseDown(event, index)}
                  onMouseEnter={() => setActive(index)}
                >
                  <span className="font-mono font-semibold text-slate-800">{suggestion.code}</span>
                  <span className="text-slate-400"> - </span>
                  <span className="text-slate-600">{suggestion.name}</span>
                </button>
              ))
            )}
          </div>,
          document.body,
        )}
      </div>
      <span className={labelClass} title={labelInfo.text}>{labelInfo.text}</span>
    </div>
  );
}
