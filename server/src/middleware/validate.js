const Joi = require('joi');
const HttpError = require('../utils/httpError');

function validateBody(schema) {
  return (req, _res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      return next(new HttpError(400, error.details.map((d) => d.message).join(', ')));
    }
    req.body = value;
    return next();
  };
}

module.exports = {
  Joi,
  validateBody,
};
