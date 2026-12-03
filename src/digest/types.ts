// Shared contract for the morning digest (plan § 1). The reader (issue #2) implements
// ReadNight; the page, JSON, board link and route tests (plan § 2) build against these types.

// One line of runs/<night>.jsonl has `status: ok | retry | fail`.
export type RunStatus = 'ok' | 'retry' | 'fail';

// One row per job in the night.
export type DigestRow = {
  job: string;
  owner: string | null; // null in the log stays null; views show it as `—`.
  runs: number; // parsed lines for this job.
  retries: number; // parsed lines for this job with status `retry`.
  lastStatus: RunStatus; // status of the job's latest line.
  lastError: string | null; // latest `error` seen for this job; null if it had none.
  firstAt: string; // `at` of the job's first line, as in the log (ISO with offset, never UTC).
  lastAt: string; // `at` of the job's latest line, same format.
};

// A night whose file exists. `rows` are sorted by job (the reader sorts; page and JSON keep
// that order, so they never disagree). An empty file gives `rows: []`: render "nothing ran".
// `badLines` counts lines that did not parse; they are counted, never thrown.
export type Night = {
  night: string; // YYYY-MM-DD, the file name without `.jsonl`.
  rows: DigestRow[];
  badLines: number;
  // Parsed log lines per status (bad lines are not in here). The board (plan § 2c) shows these
  // beside each night's digest link.
  lines: Record<RunStatus, number>;
};

// Reads `<runsDir>/<night>.jsonl`. Returns null when there is no file for that night
// (including a `night` that is not YYYY-MM-DD); the page and the JSON answer 404 on null.
export type ReadNight = (runsDir: string, night: string) => Night | null;
