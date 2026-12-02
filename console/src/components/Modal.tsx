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
  type ReactNode,
} from "react";
import styles from "./Modal.module.css";
import { cancelValue, createModalQueue, type ModalKind } from "./modalQueue";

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

function restoreFocus(element: Element | null) {
  if (element instanceof HTMLElement && element.isConnected) element.focus();
}

export function ModalProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ModalRequest | null>(null);
  const invokerRef = useRef<Element | null>(null);
  const sequence = useRef(0);

  /* The queue is the ordering source of truth: several calls can arrive in one tick, before
     React has rendered the first one, and each must still take its place in line. It also owns
     settlement, so unmounting cancels pending callers instead of stranding their Promises. */
  const queue = useMemo(
    () =>
      createModalQueue<ModalRequest>({
        onChange: (next) => {
          if (next && !invokerRef.current) {
            invokerRef.current = typeof document === "undefined" ? null : document.activeElement;
          }
          setActive(next);
        },
        onSettle: (request, value) => request.resolve(value),
      }),
    [],
  );

  useEffect(() => {
    /* React StrictMode runs cleanup and setup again in development, so reopen on setup. */
    queue.reopen();
    return () => {
      queue.close(false);
      restoreFocus(invokerRef.current);
      invokerRef.current = null;
    };
  }, [queue]);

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
        queue.enqueue({ id: `modal-${++sequence.current}`, type: "alert", title, message, initialValue: "", resolve: () => resolve() });
      }),
    [queue],
  );

  const confirmFn = useCallback(
    (message: string, title?: string) =>
      new Promise<boolean>((resolve) => {
        queue.enqueue({
          id: `modal-${++sequence.current}`,
          type: "confirm",
          title,
          message,
          initialValue: "",
          resolve: (value) => resolve(value === true),
        });
      }),
    [queue],
  );

  const promptFn = useCallback(
    (message: string, defaultValue?: string, title?: string) =>
      new Promise<string | null>((resolve) => {
        queue.enqueue({
          id: `modal-${++sequence.current}`,
          type: "prompt",
          title,
          message,
          initialValue: defaultValue ?? "",
          resolve: (value) => resolve(typeof value === "string" ? value : null),
        });
      }),
    [queue],
  );

  const api = useMemo<ModalContextValue>(
    () => ({ alert: alertFn, confirm: confirmFn, prompt: promptFn }),
    [alertFn, confirmFn, promptFn],
  );

  return (
    <ModalContext.Provider value={api}>
      {children}
      {active && (
        <ModalDialog
          key={active.id}
          request={active}
          onSettle={(value, activation) => queue.settle(active.id, value, activation)}
        />
      )}
    </ModalContext.Provider>
  );
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableNodes(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
}

function ModalDialog({
  request,
  onSettle,
}: {
  request: ModalRequest;
  onSettle: (value: any, activation?: number) => void;
}) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  /* Controlled per request: the dialog is keyed by request id, so this resets itself. */
  const [value, setValue] = useState(request.initialValue);

  const cancel = (activation?: number) => onSettle(cancelValue(request.type), activation);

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

  /* Keyboard handling lives on the document in the capture phase: Escape must cancel and Tab
     must stay inside the dialog even when focus has already moved somewhere behind it. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onSettle(cancelValue(request.type), event.timeStamp);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      event.preventDefault();
      const nodes = focusableNodes(dialog);
      if (nodes.length === 0) {
        dialog.focus();
        return;
      }
      const focused = document.activeElement;
      const index = nodes.indexOf(focused as HTMLElement);
      /* Focus outside the dialog (or on the dialog itself) enters at the matching end, and
         moving past either end wraps, so the page behind can never be reached by tabbing. */
      const step = event.shiftKey ? -1 : 1;
      const next = index < 0 ? (step === 1 ? nodes[0] : nodes[nodes.length - 1]) : nodes[(index + step + nodes.length) % nodes.length];
      next.focus();
    };
    /* Programmatic or assistive focus that lands behind the dialog is pulled back in. */
    const onFocusIn = (event: FocusEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.contains(event.target as Node)) return;
      dialog.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [onSettle, request.type]);

  /* The page behind the dialog must not scroll while it is open. */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const submit = (activation?: number) => {
    if (request.type === "alert") onSettle(undefined, activation);
    else if (request.type === "confirm") onSettle(true, activation);
    else onSettle(value, activation);
  };

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        /* Only a press that starts on the backdrop dismisses; a drag out of the input does not. */
        if (event.target === event.currentTarget) cancel(event.timeStamp);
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
            /* The prompt question is the input's accessible name; there is no separate label. */
            aria-labelledby={messageId}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSettle(value, event.timeStamp);
              }
            }}
          />
        )}
        <div className={styles.actions}>
          {request.type !== "alert" && (
            <button
              ref={cancelRef}
              type="button"
              className={styles.cancelBtn}
              onClick={(event) => cancel(event.timeStamp)}
            >
              Cancel
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={request.type === "alert" ? styles.okBtn : styles.dangerBtn}
            onClick={(event) => submit(event.timeStamp)}
          >
            {request.type === "alert" ? "OK" : request.type === "confirm" ? "Confirm" : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}
