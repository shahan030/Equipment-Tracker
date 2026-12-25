// An error whose message is safe to send to the client.
class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.expose = true;
    if (errors) this.errors = errors;
  }

  static badRequest(message, errors) {
    return new HttpError(400, message, errors);
  }

  static unauthorized(message = 'Authentication required') {
    return new HttpError(401, message);
  }

  static notFound(message) {
    return new HttpError(404, message);
  }

  static conflict(message) {
    return new HttpError(409, message);
  }
}

module.exports = HttpError;
