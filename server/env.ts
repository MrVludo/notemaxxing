/** The few parts of Cloudflare's D1 that are used here. */
export interface Statement {
  bind(...values: unknown[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}

export interface Env {
  /** The built app. */
  ASSETS: { fetch(req: Request): Promise<Response> }
  DB: { prepare(sql: string): Statement; batch<T>(statements: Statement[]): Promise<{ results: T[] }[]> }
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** Who may sign in, separated by commas. Nobody else gets an account. */
  ALLOWED_EMAILS?: string
  /** Only on this computer: signs in as this address without Google. */
  DEV_LOGIN?: string
}

export interface User {
  id: string
  email: string
  seq: number
  /** Default reminder times, JSON. */
  reminders: string | null
  /** Hash of the session this request belongs to. */
  session: string
}

export const isLocal = (url: URL) => ['localhost', '127.0.0.1'].includes(url.hostname)
