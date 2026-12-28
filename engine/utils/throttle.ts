export function throttle<T extends(...args: any[]) => any>(callback: T): T & {cancel: () => void} {
    let pending = false;
    let frameId: number | null = null;
    let lastArgs: any[];

    const throttled: T = ((...args: any[]) => {
        lastArgs = args;
        if (frameId) {
            pending = true;
        } else {
            callback(...lastArgs);
            frameId = requestAnimationFrame(() => {
                frameId = null;
                if (pending) {
                    callback(...lastArgs);
                    pending = false;
                }
            });
        }
    }) as any;

    const cancel = () => {
        // TODO: resolve cast once types are updated
        cancelAnimationFrame(frameId!);
        pending = false;
        frameId = null;
    };

    return Object.assign(throttled, {cancel});
}

type Task = () => void;

declare const __TEST__: boolean;

interface AsyncTaskQueue {
    add: (task: Task, moreComing?: boolean) => void;
    flush: () => void;
    cancel: () => void;
}

// Gloam: how long a task waits for others that are on their way.
const HOLD_MS = 200;

export function createAsyncTasksQueue(): AsyncTaskQueue {
    const tasks: Task[] = [];
    let frameId: number | null = null;
    let holdId: ReturnType<typeof setTimeout> | null = null;

    function runTasks() {
        let task: Task | undefined;
        while ((task = tasks.shift())) {
            task();
        }
        frameId = null;
        if (__TEST__) {
            document.dispatchEvent(new CustomEvent('__darkreader__test__asyncQueueComplete'));
        }
    }

    function flush() {
        if (holdId) {
            clearTimeout(holdId);
            holdId = null;
        }
        if (tasks.length > 0 && !frameId) {
            frameId = requestAnimationFrame(runTasks);
        }
    }

    // Gloam: each run changes rules in sheets the page is using, and Safari then works out the style of the
    // whole page again. So while more tasks are on their way, the first one waits for them, up to HOLD_MS.
    function add(task: Task, moreComing = false) {
        tasks.push(task);
        if (!moreComing) {
            flush();
        } else if (!frameId && !holdId) {
            holdId = setTimeout(flush, HOLD_MS);
        }
    }

    function cancel() {
        tasks.splice(0);
        if (holdId) {
            clearTimeout(holdId);
            holdId = null;
        }
        // TODO: resolve cast once types are updated
        cancelAnimationFrame(frameId!);
        frameId = null;
    }

    return {add, flush, cancel};
}

const delayTokens = new Set<symbol>;

export function requestAnimationFrameOnce(token: symbol, callback: () => void): void {
    if (delayTokens.has(token)) {
        return;
    }
    delayTokens.add(token);
    requestAnimationFrame(() => {
        delayTokens.delete(token);
        callback();
    });
}
