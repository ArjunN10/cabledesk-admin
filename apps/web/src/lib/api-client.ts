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

export interface ApiRequestOptions extends RequestInit {
  _retry?: boolean;
}

// Single-flight mutex promise to prevent concurrent duplicate refresh requests
let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

async function attemptSilentRefresh(): Promise<boolean> {
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
      const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
      const refreshUrl = `${baseWithoutV1}/api/v1/auth/refresh`;

      const response = await fetch(refreshUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });

      const data = await response.json().catch(() => ({}));
      return response.ok && data?.success === true;
    } catch {
      return false;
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

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Ensures httpOnly auth cookies are sent
  });

  const isAuthEndpoint =
    endpoint.includes('/auth/login') ||
    endpoint.includes('/auth/refresh') ||
    endpoint.includes('/auth/logout');

  // If 401 received and not an explicit auth attempt, silently refresh and retry once
  if (response.status === 401 && !isAuthEndpoint && !options._retry) {
    const refreshed = await attemptSilentRefresh();
    if (refreshed) {
      return apiClient<T>(endpoint, {
        ...options,
        _retry: true,
      });
    }

    // Refresh token expired or session terminated — notify context
    if (typeof window !== 'undefined') {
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

