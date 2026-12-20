import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

interface ApiErrorBody {
  error?: {
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

interface ApiErrorLike {
  previewBlocked?: boolean;
  message?: string;
  response?: {
    status?: number;
    data?: ApiErrorBody;
  };
}

let previewReadOnly = false;
let previewNotice = '';

export function setPreviewReadOnly(readOnly: boolean, notice = ''): void {
  previewReadOnly = readOnly;
  previewNotice = notice;
}

function blockedPreviewWrite(url: string): Error | null {
  if (!previewReadOnly || url.endsWith('/api/chains/parse')) return null;
  const error = new Error(previewNotice || '只读视角预览中，当前不可执行写操作') as Error & {
    previewBlocked?: boolean;
  };
  error.previewBlocked = true;
  return error;
}

export function getErrorMessage(error: unknown, fallback = '操作失败，请稍后重试'): string {
  const err = error as ApiErrorLike | null;
  if (err?.previewBlocked && err.message) return err.message;
  const apiError = err?.response?.data?.error;
  if (apiError?.message) return apiError.message;
  const fieldErrors = apiError?.fieldErrors;
  if (fieldErrors) {
    for (const messages of Object.values(fieldErrors)) {
      if (messages && messages[0]) return messages[0];
    }
  }
  return fallback;
}

async function parse<T>(promise: Promise<{ status: number; data: T }>): Promise<T> {
  const res = await promise;
  if (res.status >= 400) {
    const error = new Error('request failed') as Error & { response: typeof res };
    error.response = res;
    throw error;
  }
  return res.data;
}

export function apiGet<T>(url: string): Promise<T> {
  return parse<T>(axiosForBackend.get<T>(url));
}

export function apiPost<T>(url: string, body?: unknown): Promise<T> {
  const blocked = blockedPreviewWrite(url);
  if (blocked) return Promise.reject(blocked);
  return parse<T>(axiosForBackend.post<T>(url, body ?? {}));
}

export function apiPut<T>(url: string, body?: unknown): Promise<T> {
  const blocked = blockedPreviewWrite(url);
  if (blocked) return Promise.reject(blocked);
  return parse<T>(axiosForBackend.put<T>(url, body ?? {}));
}

export function apiPatch<T>(url: string, body?: unknown): Promise<T> {
  const blocked = blockedPreviewWrite(url);
  if (blocked) return Promise.reject(blocked);
  return parse<T>(axiosForBackend.patch<T>(url, body ?? {}));
}

export function apiDelete<T>(url: string): Promise<T> {
  const blocked = blockedPreviewWrite(url);
  if (blocked) return Promise.reject(blocked);
  return parse<T>(axiosForBackend.delete<T>(url));
}
