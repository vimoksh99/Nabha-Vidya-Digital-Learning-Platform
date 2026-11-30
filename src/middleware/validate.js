const { AppError } = require('./errorHandler');

function requireFields(body, fields) {
  const missing = fields.filter((f) => {
    const val = body ? body[f] : undefined;
    return val === undefined || val === null || (typeof val === 'string' && val.trim() === '');
  });
  if (missing.length > 0) {
    throw new AppError(
      `Missing required fields: ${missing.join(', ')}`,
      400,
      'VALIDATION_ERROR',
      { missing }
    );
  }
}

function parsePositiveInt(value, fieldName = 'id') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`Invalid ${fieldName}. Expected a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  return num;
}

module.exports = {
  requireFields,
  parsePositiveInt
};
