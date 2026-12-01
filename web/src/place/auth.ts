// The sign-in client (docs/DESIGN.md §3 intro, §3.2). Same exports and result shape as the
// Better Auth client it replaces, so callers change only their import: each function `fetch`es
// the Directory raw route of the same path and resolves `{data, error}`, where `error` carries
// the route's `{code, message}` body and the HTTP status. It never rejects for an HTTP error.
import type { AuthErrorCode } from './iface'

export interface AuthError {
  code?: AuthErrorCode | (string & {})
  message?: string
  status: number
  statusText: string
}

export type AuthResult<T> =
  { data: T; error: null } | { data: null; error: AuthError }

async function post<T>(path: string, body: unknown): Promise<AuthResult<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
  } catch (cause) {
    return {
      data: null,
      error: {
        status: 0,
        statusText: '',
        message: cause instanceof Error ? cause.message : String(cause),
      },
    }
  }
  const parsed: unknown = await response.json().catch(() => null)
  if (response.ok) return { data: parsed as T, error: null }
  const fields =
    typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {}
  return {
    data: null,
    error: {
      code: typeof fields.code === 'string' ? fields.code : undefined,
      message: typeof fields.message === 'string' ? fields.message : undefined,
      status: response.status,
      statusText: response.statusText,
    },
  }
}

export type SocialProvider = 'github' | 'google'

export const signIn = {
  /** Starts OAuth. With `disableRedirect` the caller navigates to `data.url` itself. */
  async social(input: {
    provider: SocialProvider
    callbackURL?: string
    errorCallbackURL?: string
    disableRedirect?: boolean
  }): Promise<AuthResult<{ url: string; redirect: boolean }>> {
    const result = await post<{ url: string; redirect: boolean }>(
      '/api/auth/sign-in/social',
      input,
    )
    if (result.data && !input.disableRedirect)
      window.location.assign(result.data.url)
    return result
  },
  emailOtp(input: {
    email: string
    otp: string
  }): Promise<AuthResult<{ token: string | null }>> {
    return post('/api/auth/sign-in/email-otp', input)
  },
}

export const emailOtp = {
  sendVerificationOtp(input: {
    email: string
    type: 'sign-in'
  }): Promise<AuthResult<{ success: boolean }>> {
    return post('/api/auth/email-otp/send-verification-otp', input)
  },
}

export function signOut(): Promise<AuthResult<{ success: boolean }>> {
  return post('/api/auth/sign-out', {})
}

export function unlinkAccount(input: {
  accountId: string
}): Promise<AuthResult<{ status: boolean }>> {
  return post('/api/auth/unlink-account', input)
}

export const authClient = { signIn, emailOtp, signOut, unlinkAccount }
