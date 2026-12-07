/** Kleine, wiederverwendbare UI-Bausteine. */
import {
  Children, cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode,
} from 'react';
import { Icon } from './icons';

export function Modal({ open, title, onClose, children, footer, wide }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={e => { e.preventDefault(); onClose(); }} style={wide ? { width: 'min(720px, calc(100vw - 24px))' } : undefined}>
      {open && (
        <>
          <div className="dlg-head">
            <h2 style={{ flex: 1 }}>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="close" /></button>
          </div>
          <div className="dlg-body">{children}</div>
          {footer && <div className="dlg-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

/** Beschriftetes Eingabefeld. Das erste Kind-Element erhält die id, auf die das <label> zeigt. */
export function Field({ label, hint, children, error }: { label: string; hint?: ReactNode; children: ReactNode; error?: string }) {
  const id = useId();
  const msgId = `${id}-msg`;
  let linked = false;
  const kids = Children.map(children, child => {
    if (!linked && isValidElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>(child)) {
      linked = true;
      return cloneElement(child, {
        id: child.props.id ?? id,
        'aria-describedby': error || hint ? msgId : undefined,
        'aria-invalid': error ? true : undefined,
      });
    }
    return child;
  });
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {kids}
      {error ? <small id={msgId} style={{ color: 'var(--danger)' }}>{error}</small> : hint ? <small id={msgId}>{hint}</small> : null}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, ariaLabel }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; ariaLabel?: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={ariaLabel}>
      {options.map(o => (
        <button type="button" key={o.value} role="radio" aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'neutral'; children: ReactNode }) {
  return (
    <div className={`notice ${kind}`} role={kind === 'warn' ? 'alert' : undefined}>
      <Icon name={kind === 'warn' ? 'warn' : 'info'} />
      <div>{children}</div>
    </div>
  );
}

const ToastCtx = createContext<(msg: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

export function PageHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {right && <div className="row">{right}</div>}
    </div>
  );
}
