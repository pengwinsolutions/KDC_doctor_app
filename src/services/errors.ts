/** The app's service failure: what every service (live or demo) throws. */
export class ServiceError extends Error {
  /** Every message the server gave for `field` (the message is the first). */
  public details: string[];
  constructor(public code: string, message: string, public field?: string, details?: string[]) {
    super(message);
    this.details = details?.length ? details : [message];
  }
}
