"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import styles from "./Modal.module.css";

type ModalKind = "alert" | "confirm" | "prompt";

interface ModalRequest {
  id: string;
  type: ModalKind;
  title?: string;
  message: string;
  /** Starting value for the prompt input, reset for every request. */
  initialValue: string;
  /** Called exactly once for this request. */
  resolve: (value: any) => void;
}

interface ModalContextValue {
  alert: (message: string, title?: string) => Promise<void>;
  confirm: (message: string, title?: string) => Promise<boolean>;
  prompt: (message: string, defaultValue?: string, title?: string) => Promise<string | null>;
}

const ModalContext = createContext<ModalContextValue | null>(null);

export function useModal(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error("useModal must be used within ModalProvider");
  return ctx;
}

/** Safe cancellation value for a request that can no longer be answered. */
function cancelValue(type: ModalKind): undefined | false | null {
  return type === "alert" ? undefined : type === "confirm" ? false : null;
}

function restoreFocus(element: Element | null) {
  if (element instanceof HTMLElement && element.isConnected) element.focus();
}

export function ModalProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ModalRequest | null>(null);

  /* Refs are the ordering source of truth: several calls can arrive in one tick, before
     React has rendered the first one, and each must still take its place in the queue. */
  const activeRef = useRef<ModalRequest | null>(null);
  const queueRef = useRef<ModalRequest[]>([]);
  const settledRef = useRef(new Set<string>());
  const invokerRef = useRef<Element | null>(null);
  const sequence = useRef(0);

  const showNext = useCallback(() => {
    const next = queueRef.current.shift() ?? null;
    activeRef.current = next;
    setActive(next);
  }, []);

  const enqueue = useCallback(
    (request: Omit<ModalRequest, "id" | "resolve">, resolve: (value: any) => void) => {
      const entry: ModalRequest = { ...request, id: `modal-${++sequence.current}`, resolve };
      if (activeRef.current) {
        queueRef.current.push(entry);
        return;
      }
      activeRef.current = entry;
      if (!invokerRef.current) invokerRef.current = typeof document === "undefined" ? null : document.activeElement;
      setActive(entry);
    },
    [],
  );

  /** The single settle path: each request resolves once, then the next one is shown. */
  const settle = useCallback(
    (id: string, value: any) => {
      if (settledRef.current.has(id)) return;

      const current = activeRef.current;
      if (!current || current.id !== id) {
        /* A queued request that was cancelled (for example by unmount) must still settle
           instead of leaving its Promise pending forever. */
        const index = queueRef.current.findIndex((request) => request.id === id);
        if (index < 0) return;
        const [queued] = queueRef.current.splice(index, 1);
        settledRef.current.add(id);
        queued.resolve(value);
        return;
      }

      settledRef.current.add(id);
      activeRef.current = null;
      current.resolve(value);
      showNext();
    },
    [showNext],
  );

  /* Settle everything still pending when the provider goes away. */
  useEffect(
    () => () => {
      const pending = [activeRef.current, ...queueRef.current].filter(
        (request): request is ModalRequest => request !== null,
      );
      activeRef.current = null;
      queueRef.current = [];
      for (const request of pending) {
        if (settledRef.current.has(request.id)) continue;
        settledRef.current.add(request.id);
        request.resolve(cancelValue(request.type));
      }
      restoreFocus(invokerRef.current);
      invokerRef.current = null;
    },
    [],
  );

  /* Return focus to the invoker once the whole queue has drained. */
  useEffect(() => {
    if (active) return;
    const invoker = invokerRef.current;
    if (!invoker) return;
    invokerRef.current = null;
    restoreFocus(invoker);
  }, [active]);

  const alertFn = useCallback(
    (message: string, title?: string) =>
      new Promise<void>((resolve) => {
        enqueue({ type: "alert", title, message, initialValue: "" }, () => resolve());
      }),
    [enqueue],
  );

  const confirmFn = useCallback(
    (message: string, title?: string) =>
      new Promise<boolean>((resolve) => {
        enqueue({ type: "confirm", title, message, initialValue: "" }, (value) => resolve(value === true));
      }),
    [enqueue],
  );

  const promptFn = useCallback(
    (message: string, defaultValue?: string, title?: string) =>
      new Promise<string | null>((resolve) => {
        enqueue({ type: "prompt", title, message, initialValue: defaultValue ?? "" }, (value) =>
          resolve(typeof value === "string" ? value : null),
        );
      }),
    [enqueue],
  );

  const api = useMemo<ModalContextValue>(
    () => ({ alert: alertFn, confirm: confirmFn, prompt: promptFn }),
    [alertFn, confirmFn, promptFn],
  );

  return (
    <ModalContext.Provider value={api}>
      {children}
      {active && <ModalDialog key={active.id} request={active} onSettle={(value) => settle(active.id, value)} />}
    </ModalContext.Provider>
  );
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function ModalDialog({ request, onSettle }: { request: ModalRequest; onSettle: (value: any) => void }) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  /* Controlled per request: the dialog is keyed by request id, so this resets itself. */
  const [value, setValue] = useState(request.initialValue);

  const cancel = () => onSettle(cancelValue(request.type));

  /* Prompt focuses its input, a destructive confirmation focuses Cancel, an alert focuses OK. */
  useEffect(() => {
    if (request.type === "prompt") {
      promptRef.current?.focus();
      promptRef.current?.select();
    } else if (request.type === "confirm") {
      cancelRef.current?.focus();
    } else {
      confirmRef.current?.focus();
    }
  }, [request.type]);

  /* Escape cancels consistently, even if focus escaped the dialog. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onSettle(cancelValue(request.type));
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onSettle, request.type]);

  /* The page behind the dialog must not scroll while it is open. */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  /* Keep Tab and Shift+Tab inside the dialog. */
  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const nodes = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (nodes.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const focused = document.activeElement;
    if (event.shiftKey) {
      if (focused === first || !dialog.contains(focused)) {
        event.preventDefault();
        last.focus();
      }
    } else if (focused === last || !dialog.contains(focused)) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = () => {
    if (request.type === "alert") onSettle(undefined);
    else if (request.type === "confirm") onSettle(true);
    else onSettle(value);
  };

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        /* Only a press that starts on the backdrop dismisses; a drag out of the input does not. */
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div
        ref={dialogRef}
        className={styles.modal}
        role={request.type === "prompt" ? "dialog" : "alertdialog"}
        aria-modal="true"
        aria-labelledby={request.title ? titleId : messageId}
        aria-describedby={request.title ? messageId : undefined}
        tabIndex={-1}
        onKeyDown={trapFocus}
      >
        {request.title && (
          <div className={styles.title} id={titleId}>
            {request.title}
          </div>
        )}
        <div className={styles.message} id={messageId}>
          {request.message}
        </div>
        {request.type === "prompt" && (
          <input
            ref={promptRef}
            className={styles.input}
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSettle(value);
              }
            }}
          />
        )}
        <div className={styles.actions}>
          {request.type !== "alert" && (
            <button ref={cancelRef} type="button" className={styles.cancelBtn} onClick={cancel}>
              Cancel
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={request.type === "alert" ? styles.okBtn : styles.dangerBtn}
            onClick={submit}
          >
            {request.type === "alert" ? "OK" : request.type === "confirm" ? "Confirm" : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}
