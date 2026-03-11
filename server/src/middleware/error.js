function notFound(_req, res) {
  res.status(404).json({ message: 'Not found' });
}

function errorHandler(error, _req, res, _next) {
  const status = error.status || 500;
  const message = error.message || 'Internal server error';

  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error(error);
  }

  res.status(status).json({ message });
}

module.exports = {
  notFound,
  errorHandler,
};
