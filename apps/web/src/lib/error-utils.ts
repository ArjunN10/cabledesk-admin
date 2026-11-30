import { ApiError } from './api-client';

export interface FormattedError {
  title: string;
  message: string;
  suggestion?: string;
  code?: string;
  status?: number;
}

/**
 * Transforms any backend or client exception into a clean, user-friendly, and actionable error object.
 */
export function formatErrorMessage(err: unknown, fallbackMessage = 'An unexpected error occurred'): FormattedError {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'INVALID_CREDENTIALS':
        return {
          title: 'Incorrect Credentials',
          message: 'The email address or password entered does not match our records.',
          suggestion: 'Please verify your credentials or select a 1-click test role below.',
          code: err.code,
          status: err.status,
        };

      case 'ACCOUNT_LOCKED':
        return {
          title: 'Account Temporarily Locked',
          message: 'This account has been temporarily locked due to multiple consecutive failed sign-in attempts.',
          suggestion: 'For security reasons, access is paused for 15 minutes. Please wait before trying again.',
          code: err.code,
          status: err.status,
        };

      case 'ACCOUNT_DISABLED':
        return {
          title: 'Account Deactivated',
          message: 'Your operator account has been deactivated.',
          suggestion: 'Please contact the system Super Admin to reactivate your access.',
          code: err.code,
          status: err.status,
        };

      case 'RATE_LIMIT':
        return {
          title: 'Rate Limit Reached',
          message: 'Too many requests were sent in a short window.',
          suggestion: 'Please slow down and wait a minute before retrying.',
          code: err.code,
          status: err.status,
        };

      case 'SESSION_REVOKED':
      case 'UNAUTHORIZED':
        return {
          title: 'Authentication Required',
          message: 'Your active session has expired or is invalid.',
          suggestion: 'Please sign in again to re-authenticate.',
          code: err.code,
          status: err.status,
        };

      case 'FORBIDDEN':
      case 'PERMISSION_DENIED':
        return {
          title: 'Access Restricted',
          message: err.message || 'You do not have administrative permission to perform this action.',
          suggestion: 'Contact your administrator if you require permissions for this resource.',
          code: err.code,
          status: err.status,
        };

      case 'VALIDATION_ERROR':
        return {
          title: 'Validation Error',
          message: err.message || 'Some of the submitted information is incomplete or invalid.',
          suggestion: 'Please review the highlighted form fields and try again.',
          code: err.code,
          status: err.status,
        };

      case 'NOT_FOUND':
        return {
          title: 'Record Not Found',
          message: err.message || 'The requested resource or record could not be found.',
          suggestion: 'It may have been deleted, archived, or the link has changed.',
          code: err.code,
          status: err.status,
        };

      case 'NETWORK_ERROR': {
        const details = err.details as { suggestion?: string } | undefined;
        return {
          title: 'Server Connection Timeout',
          message: err.message || 'Could not establish connection to the Digital Cable Vision API server.',
          suggestion:
            details?.suggestion ||
            'The backend service may be waking up from idle (~30 seconds on Render) or restarting after a deployment. Please wait a moment and try again.',
          code: err.code,
          status: err.status,
        };
      }

      case 'INTERNAL_ERROR':
        return {
          title: 'Internal Server Error',
          message: 'The server encountered an unexpected error while processing your request.',
          suggestion: 'Please try again in a few moments. If the issue persists, contact technical support.',
          code: err.code,
          status: err.status,
        };

      default:
        return {
          title: 'Operation Failed',
          message: err.message || fallbackMessage,
          suggestion: (err.details as { suggestion?: string })?.suggestion,
          code: err.code,
          status: err.status,
        };
    }
  }

  if (err instanceof Error) {
    if (
      err.message === 'Failed to fetch' ||
      err.message.includes('fetch') ||
      err.message.includes('NetworkError') ||
      err.message.includes('ECONNREFUSED')
    ) {
      return {
        title: 'Server Connection Timeout',
        message: 'Could not connect to the CableDesk API server.',
        suggestion:
          'If the server was idle (Render free tier), it may take ~30 seconds to wake up. Please wait a moment and click Retry Connection.',
        code: 'NETWORK_ERROR',
      };
    }

    return {
      title: 'Application Error',
      message: err.message || fallbackMessage,
      code: 'CLIENT_ERROR',
    };
  }

  return {
    title: 'Unexpected Error',
    message: typeof err === 'string' ? err : fallbackMessage,
  };
}
