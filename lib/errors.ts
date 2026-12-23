export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}
export class NotFoundError extends ApiError {
  constructor(message: string) {
    super(message, 404);
  }
}
export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
