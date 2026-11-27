export class RuleError extends Error {
  readonly code: string;
  readonly category = 'validation';

  constructor(code: string, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}

export class PermissionError extends Error {
  readonly category = 'permission';

  constructor(message: string) {
    super(message);
    this.name = 'PermissionError';
  }
}
