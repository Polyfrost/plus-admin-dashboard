export type LogLevel = "error" | "warn" | "info" | "debug";

const LEVEL = /\b(?:(FATAL|SEVERE|ERROR)|(WARN(?:ING)?)|(INFO)|(DEBUG|TRACE))\b/;
const ERROR_LINE = /\bCaused by\b|Exception\b|EXCEPTION_/;
const STACK_LINE = /^\s+(at |\.\.\. \d+ more)/;
/** A log's level sits in its prefix, so the same word later in a message doesn't count. */
const PREFIX_CHARS = 160;

export const LEVEL_CLASS: Record<LogLevel, string> = {
    error: "text-destructive",
    warn: "text-amber-700 dark:text-amber-400",
    info: "text-sky-800 dark:text-sky-300",
    debug: "text-muted-foreground",
};

/** Lines without their own level, such as stack traces, take the level of the line they follow. */
export function logLevels(lines: string[]): (LogLevel | null)[] {
    let entry: LogLevel | null = null;
    let inTrace = false;
    return lines.map((line) => {
        const found = LEVEL.exec(line.slice(0, PREFIX_CHARS));
        if (found) entry = found[1] ? "error" : found[2] ? "warn" : found[3] ? "info" : "debug";
        inTrace = ERROR_LINE.test(line) || (inTrace && STACK_LINE.test(line));
        return inTrace ? "error" : entry;
    });
}
