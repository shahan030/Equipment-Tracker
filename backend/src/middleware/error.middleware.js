const fail = (res, status, message, errors) =>
  res.status(status).json({ success: false, message, ...(errors && { errors }) });

// Every error response has the shape { success: false, message, errors? }.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Malformed JSON body');
  if (err.name === 'CastError') return fail(res, 400, `Invalid value for '${err.path}'`);

  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return fail(res, 400, 'Validation failed', errors);
  }

  if (err.code === 11000) {
    return fail(res, 409, `Duplicate value for: ${Object.keys(err.keyPattern || {}).join(', ')}`);
  }

  const status = err.status || 500;
  if (status >= 500) console.error(err);
  fail(res, status, err.expose ? err.message : 'Internal server error', err.errors);
}

module.exports = errorHandler;
