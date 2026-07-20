import { describe, it, expect } from 'vitest';
import { ApiError } from './client';

describe('ApiError', () => {
  it('should initialize with status, message, and optional data', () => {
    const status = 404;
    const message = 'Not Found';
    const data = { detail: 'Resource not found' };

    const error = new ApiError(status, message, data);

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
    expect(error.data).toEqual(data);
    expect(error.name).toBe('ApiError');
  });

  it('should initialize with status and message without optional data', () => {
    const status = 500;
    const message = 'Internal Server Error';

    const error = new ApiError(status, message);

    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
    expect(error.data).toBeUndefined();
    expect(error.name).toBe('ApiError');
  });
});
