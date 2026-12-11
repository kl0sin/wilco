// What the CLI exits with: 1 when wilco refused (or anything else went wrong), 2 for a command used wrongly, 3 when it cannot sign in or reach wilco.
export const REFUSED = 1;
export const USAGE = 2;
export const AUTH = 3;

// One plain sentence for the person, and the exit code. `code` is wilco's own error code, when it gave one.
export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode: number = REFUSED,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const usage = (message: string) => new CliError(message, USAGE);
