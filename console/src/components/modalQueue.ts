/* Ordering and settlement rules for the console modal provider.
   Deliberately free of React and the DOM so the queue, its cancellation and its activation
   guard can be exercised directly by tests. */

export type ModalKind = "alert" | "confirm" | "prompt";

export interface QueuedRequest {
  id: string;
  type: ModalKind;
}

/**
 * A replacement dialog renders under the pointer and focus where the previous one was answered,
 * so the trailing click of a double-click (or a key repeat) can land on it. Activations that
 * arrive within this window after a dismissal are therefore ignored.
 * 500 ms is the usual double-click threshold; nothing is delayed, the extra activation is dropped.
 */
export const REPLACEMENT_ACTIVATION_GUARD_MS = 500;

/** Value a request resolves with when it can no longer be answered. */
export function cancelValue(type: ModalKind): undefined | false | null {
  return type === "alert" ? undefined : type === "confirm" ? false : null;
}

export interface ModalQueueHooks<Request extends QueuedRequest> {
  /** Called with the request that should render now, or null when none is left. */
  onChange: (active: Request | null) => void;
  /** Called exactly once per request; resolve the caller's promise here. */
  onSettle: (request: Request, value: unknown) => void;
  /** Override for the activation guard window, in the same clock as the activation timestamps. */
  guardMs?: number;
}

export interface ModalQueue<Request extends QueuedRequest> {
  enqueue: (request: Request) => void;
  /** Settles the request and returns true, or returns false when the call was ignored. */
  settle: (id: string, value: unknown, activation?: number) => boolean;
  /** Cancels everything pending; requests enqueued afterwards settle immediately. */
  close: (notify?: boolean) => void;
  reopen: () => void;
  readonly active: Request | null;
  readonly guardUntil: number | null;
  readonly pending: Request[];
  readonly closed: boolean;
}

export function createModalQueue<Request extends QueuedRequest>(
  hooks: ModalQueueHooks<Request>,
): ModalQueue<Request> {
  const guardMs = hooks.guardMs ?? REPLACEMENT_ACTIVATION_GUARD_MS;
  const queue: Request[] = [];
  let active: Request | null = null;
  let guardUntil: number | null = null;
  let closed = false;

  const enqueue = (request: Request) => {
    /* Nothing can render or answer a request once the provider is gone, so settle it here
       instead of leaving an async caller waiting forever. */
    if (closed) {
      hooks.onSettle(request, cancelValue(request.type));
      return;
    }
    if (active) {
      queue.push(request);
      return;
    }
    active = request;
    guardUntil = null;
    hooks.onChange(active);
  };

  const settle = (id: string, value: unknown, activation?: number) => {
    if (active?.id !== id) {
      /* A request that is still queued can be cancelled (for example on unmount) and must
         still settle instead of leaving its Promise pending. */
      const index = queue.findIndex((request) => request.id === id);
      if (index < 0) return false;
      const [queued] = queue.splice(index, 1);
      hooks.onSettle(queued, value);
      return true;
    }
    /* The tail of the gesture that dismissed the previous dialog is not an answer to this one. */
    if (activation !== undefined && guardUntil !== null && activation < guardUntil) return false;

    const settled = active;
    /* Removal is the only bookkeeping: a settled request is no longer reachable, so no set of
       historical ids accumulates for the lifetime of the provider. */
    active = queue.shift() ?? null;
    guardUntil = active && activation !== undefined ? activation + guardMs : null;
    hooks.onSettle(settled, value);
    hooks.onChange(active);
    return true;
  };

  const close = (notify = true) => {
    closed = true;
    const remaining = active ? [active, ...queue] : [...queue];
    active = null;
    queue.length = 0;
    guardUntil = null;
    for (const request of remaining) hooks.onSettle(request, cancelValue(request.type));
    if (notify) hooks.onChange(null);
  };

  return {
    enqueue,
    settle,
    close,
    /* Development remounts (React StrictMode) run effect cleanup and setup again; reopening
       keeps a single queue usable instead of permanently refusing to render dialogs. */
    reopen: () => {
      closed = false;
    },
    get active() {
      return active;
    },
    get guardUntil() {
      return guardUntil;
    },
    get pending() {
      return [...queue];
    },
    get closed() {
      return closed;
    },
  };
}
