/**
 * Global error handling middleware
 */
function errorHandler(err, req, res, _next) {
  console.error(`[ERROR] ${err.message}`, {
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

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

  const statusCode = err.statusCode || 500;
  const message =
    process.env.NODE_ENV === 'production' && statusCode === 500
      ? 'Internal server error'
      : err.message;

  res.status(statusCode).json({
    success: false,
    error: message,
  });
}

module.exports = { errorHandler };
