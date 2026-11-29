/**
 * Global error handling middleware
 * M5 FIX: Sanitize error responses in production to prevent information leakage
 */
function errorHandler(err, req, res, _next) {
  const isProduction = process.env.NODE_ENV === 'production';

  // Log error details server-side (always, but sanitize in production logs)
  if (isProduction) {
    console.error(`[ERROR] [${req.id || 'no-id'}] ${req.method} ${req.path} — ${err.message}`);
  } else {
    console.error(`[ERROR] [${req.id || 'no-id'}] ${err.message}`, {
      stack: err.stack,
      path: req.path,
      method: req.method,
    });
  }

  // Duplicate key (unique constraint) from PostgreSQL
  if (err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: 'A resource with that value already exists.',
    });
  }

  // Foreign key violation
  if (err.code === '23503') {
    return res.status(400).json({
      success: false,
      error: 'Referenced resource not found.',
    });
  }

  // Check constraint violation
  if (err.code === '23514') {
    return res.status(400).json({
      success: false,
      error: 'Input value violates data constraints.',
    });
  }

  const statusCode = err.statusCode || 500;

  // M5 FIX: In production, never leak internal error messages on 5xx errors
  // Also sanitize 4xx errors that might contain internal details
  let message;
  if (isProduction) {
    if (statusCode >= 500) {
      message = 'Internal server error';
    } else if (err.message && (
      err.message.includes('column') ||
      err.message.includes('relation') ||
      err.message.includes('syntax') ||
      err.message.includes('SELECT') ||
      err.message.includes('INSERT') ||
      err.message.includes('UPDATE')
    )) {
      // Sanitize any error that leaks SQL details
      message = 'Invalid request';
    } else {
      message = err.message;
    }
  } else {
    message = err.message;
  }

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(req.id ? { requestId: req.id } : {}),
  });
}

module.exports = { errorHandler };
