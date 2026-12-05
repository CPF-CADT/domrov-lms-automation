import axios from 'axios';

// Catch values may be arbitrary; expose only the fields used by error views.
export function errorDetails(error: unknown): {
  message?: string;
  response?: { status: number; data: { message?: string; error?: string } };
} {
  if (axios.isAxiosError<{ message?: string | string[]; error?: string }>(error)) {
    const response = error.response;
    const message = response?.data?.message;
    return {
      message: error.message,
      ...(response ? {
        response: {
          status: response.status,
          data: {
            message: Array.isArray(message) ? message.join(', ') : message,
            error: response.data?.error,
          },
        },
      } : {}),
    };
  }
  return error instanceof Error ? { message: error.message } : {};
}
