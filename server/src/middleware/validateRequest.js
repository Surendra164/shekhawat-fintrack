import { httpError } from '../utils/httpError.js';

export function validateRequest(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(httpError(400, 'Request validation failed.', result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message
      }))));
    }

    req.validated ??= {};
    req.validated[source] = result.data;
    return next();
  };
}
