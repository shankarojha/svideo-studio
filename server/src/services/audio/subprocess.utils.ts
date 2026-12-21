import { spawn } from "node:child_process";

export interface RunSubprocessOptions {
    command: string;
    args: string[];
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
    signal?: AbortSignal;
    label?: string;
}

export interface RunSubprocessResult {
    stdout: string;
    stderr: string;
    exitCode: number;
}

export class SubprocessError extends Error {
    constructor(
        message: string,
        public readonly exitCode: number | null,
        public readonly stdout: string,
        public readonly stderr: string,
    ) {
        super(message);
        this.name = "SubprocessError";
    }
}

export function runSubprocess(
    options: RunSubprocessOptions,
): Promise<RunSubprocessResult> {
    const label = options.label ?? options.command;

    return new Promise((resolve, reject) => {
        if (options.signal?.aborted) {
            reject(new Error(`${label} was cancelled before starting.`));
            return;
        }

        const child = spawn(options.command, options.args, {
            cwd: options.cwd,
            env: { ...process.env, ...options.env },
            stdio: ["ignore", "pipe", "pipe"],
        });

        let stdout = "";
        let stderr = "";
        let settled = false;

        const finishReject = (err: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
        };

        const finishResolve = (result: RunSubprocessResult) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(result);
        };

        let timer: NodeJS.Timeout | undefined;
        if (options.timeoutMs && options.timeoutMs > 0) {
            timer = setTimeout(() => {
                child.kill("SIGTERM");
                setTimeout(() => {
                    if (!child.killed) child.kill("SIGKILL");
                }, 3000).unref();
                finishReject(
                    new SubprocessError(
                        `${label} timed out after ${options.timeoutMs}ms`,
                        null,
                        stdout,
                        stderr,
                    ),
                );
            }, options.timeoutMs);
        }

        const onAbort = () => {
            child.kill("SIGTERM");
            setTimeout(() => {
                if (!child.killed) child.kill("SIGKILL");
            }, 3000).unref();
            finishReject(new Error(`${label} was cancelled.`));
        };

        const cleanup = () => {
            if (timer) clearTimeout(timer);
            if (options.signal) {
                options.signal.removeEventListener("abort", onAbort);
            }
        };

        if (options.signal) {
            options.signal.addEventListener("abort", onAbort, { once: true });
        }

        child.stdout.on("data", (chunk: Buffer) => {
            stdout += chunk.toString("utf8");
        });

        child.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString("utf8");
        });

        child.on("error", (err) => {
            finishReject(
                new SubprocessError(
                    `Failed to start ${label}: ${err.message}`,
                    null,
                    stdout,
                    stderr,
                ),
            );
        });

        child.on("close", (code) => {
            if (code === 0) {
                finishResolve({ stdout, stderr, exitCode: 0 });
            } else {
                const detail = stderr.trim() || stdout.trim() || `exit code ${code}`;
                finishReject(
                    new SubprocessError(
                        `${label} failed (${code}): ${detail.slice(-800)}`,
                        code,
                        stdout,
                        stderr,
                    ),
                );
            }
        });
    });
}
