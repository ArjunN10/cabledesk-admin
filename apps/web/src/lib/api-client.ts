export interface ApiResponse<T> {
  success: boolean;
  data: T;
  unreadCount?: number;
  message?: string;
  summary?: {
    totalDebitMinor?: number;
    totalCreditMinor?: number;
    [key: string]: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    unreadCount?: number;
  };
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function buildUrl(endpoint: string): string {
  if (endpoint.startsWith('http')) return endpoint;
  const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  if (cleanEndpoint.startsWith('/api/v1')) {
    return `${baseWithoutV1}${cleanEndpoint}`;
  }
  return `${rawBase.endsWith('/api/v1') ? rawBase : `${rawBase}/api/v1`}${cleanEndpoint}`;
}

export const tokenManager = {
  getAccessToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem('cabledesk_access_token');
    } catch {
      return null;
    }
  },
  getRefreshToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem('cabledesk_refresh_token');
    } catch {
      return null;
    }
  },
  setTokens: (accessToken?: string, refreshToken?: string) => {
    if (typeof window === 'undefined') return;
    try {
      if (accessToken) localStorage.setItem('cabledesk_access_token', accessToken);
      if (refreshToken) localStorage.setItem('cabledesk_refresh_token', refreshToken);
    } catch {
      // Storage unavailable or disabled
    }
  },
  getUser: <U = unknown>(): U | null => {
    if (typeof window === 'undefined') return null;
    try {
      const data = localStorage.getItem('cabledesk_user_profile');
      return data ? (JSON.parse(data) as U) : null;
    } catch {
      return null;
    }
  },
  setUser: (user: unknown) => {
    if (typeof window === 'undefined') return;
    try {
      if (user) {
        localStorage.setItem('cabledesk_user_profile', JSON.stringify(user));
      } else {
        localStorage.removeItem('cabledesk_user_profile');
      }
    } catch {
      // Storage unavailable or disabled
    }
  },
  clearTokens: () => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem('cabledesk_access_token');
      localStorage.removeItem('cabledesk_refresh_token');
      localStorage.removeItem('cabledesk_user_profile');
    } catch {
      // Storage unavailable or disabled
    }
  },
};

export interface ApiRequestOptions extends RequestInit {
  _retry?: boolean;
}

interface RefreshResult {
  success: boolean;
  isDefinitiveAuthFailure?: boolean;
}

// Single-flight mutex promise to prevent concurrent duplicate refresh requests
let isRefreshing = false;
let refreshPromise: Promise<RefreshResult> | null = null;

async function attemptSilentRefresh(): Promise<RefreshResult> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  const storedRefreshToken = tokenManager.getRefreshToken();
  if (!storedRefreshToken) {
    return { success: false, isDefinitiveAuthFailure: false };
  }

  isRefreshing = true;
  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
      const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
      const refreshUrl = `${baseWithoutV1}/api/v1/auth/refresh`;

      const response = await fetch(refreshUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken: storedRefreshToken }),
        credentials: 'include',
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.success === true && data?.data?.accessToken) {
        tokenManager.setTokens(data.data.accessToken, data.data.refreshToken);
        return { success: true };
      }

      // 401 or 403 means the refresh token has definitively expired or was revoked
      const isDefinitive = response.status === 401 || response.status === 403;
      return { success: false, isDefinitiveAuthFailure: isDefinitive };
    } catch {
      // Network error or timeout — server waking up, NOT an auth failure
      return { success: false, isDefinitiveAuthFailure: false };
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiClient<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<ApiResponse<T>> {
  const url = buildUrl(endpoint);

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach Bearer token for seamless cross-domain authentication
  const token = tokenManager.getAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include', // Ensures httpOnly auth cookies are sent
    });
  } catch (fetchErr: unknown) {
    const isLocalhostInProd =
      typeof window !== 'undefined' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1' &&
      url.includes('localhost');

    let userMessage = 'Unable to establish connection to the Digital Cable Vision API server.';
    let suggestion =
      'The backend service may be waking up from idle (~30 seconds on Render) or restarting after a deployment. Please wait a moment and retry.';

    if (isLocalhostInProd) {
      userMessage = 'API connection misconfiguration detected.';
      suggestion =
        'The frontend is attempting to connect to localhost. Please configure NEXT_PUBLIC_API_URL in your hosting platform (e.g. Vercel) to point to your live Render backend.';
    }

    throw new ApiError('NETWORK_ERROR', userMessage, 0, {
      suggestion,
      originalError: fetchErr instanceof Error ? fetchErr.message : String(fetchErr),
    });
  }

  const isAuthEndpoint =
    endpoint.includes('/auth/login') ||
    endpoint.includes('/auth/refresh') ||
    endpoint.includes('/auth/logout');

  // If 401 received and not an explicit auth attempt, silently refresh and retry once
  if (response.status === 401 && !isAuthEndpoint && !options._retry) {
    const refreshResult = await attemptSilentRefresh();
    if (refreshResult.success) {
      const freshToken = tokenManager.getAccessToken();
      const retryHeaders = new Headers(options.headers || {});
      if (freshToken) {
        retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      }
      return apiClient<T>(endpoint, {
        ...options,
        headers: retryHeaders,
        _retry: true,
      });
    }

    // Refresh token expired or session terminated — notify context
    if (refreshResult.isDefinitiveAuthFailure && typeof window !== 'undefined') {
      tokenManager.clearTokens();
      window.dispatchEvent(new CustomEvent('cabledesk:session_expired'));
    }
  }

  const data = (await response.json().catch(() => ({}))) as ApiResponse<T>;

  if (!response.ok || !data.success) {
    throw new ApiError(
      data.error?.code || 'HTTP_ERROR',
      data.error?.message || response.statusText || 'Request failed',
      response.status,
      data.error?.details
    );
  }

  return data;
}

export { formatErrorMessage, type FormattedError } from './error-utils';

