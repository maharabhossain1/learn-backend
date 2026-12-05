'use server';

import { AuthError } from 'next-auth';

import { ApiRequestError, runSandbox, submitSandbox } from './api-client';
import { signIn, signOut } from './auth';
import type { Language, SandboxRunResult, SandboxSubmitResult } from './types';

export async function loginAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  try {
    await signIn('credentials', {
      username: formData.get('username'),
      password: formData.get('password'),
      redirectTo: (formData.get('callbackUrl') as string) || '/practice',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return 'Invalid username or password.';
    }
    throw error;
  }
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: '/login' });
}

export type SandboxActionResult<T> =
  { ok: true; data: T } | { ok: false; error: { error_type: string; message: string } };

function toSandboxActionError(error: unknown): SandboxActionResult<never> {
  if (error instanceof ApiRequestError) {
    const body = error.body as { error_type?: unknown; message?: unknown } | null;
    if (body && typeof body.error_type === 'string' && typeof body.message === 'string') {
      return { ok: false, error: { error_type: body.error_type, message: body.message } };
    }
  }
  return { ok: false, error: { error_type: 'UnknownError', message: 'Something went wrong.' } };
}

export async function runSqlAction(
  questionId: number,
  language: Language,
  sql: string,
): Promise<SandboxActionResult<SandboxRunResult>> {
  try {
    const data = await runSandbox(questionId, language, sql);
    return { ok: true, data };
  } catch (error) {
    return toSandboxActionError(error);
  }
}

export async function submitSqlAction(
  questionId: number,
  language: Language,
  sql: string,
): Promise<SandboxActionResult<SandboxSubmitResult>> {
  try {
    const data = await submitSandbox(questionId, language, sql);
    return { ok: true, data };
  } catch (error) {
    return toSandboxActionError(error);
  }
}
