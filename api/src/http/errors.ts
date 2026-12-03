import { NextFunction, Request, Response } from 'express'
import { AppError } from '../domain/errors'
import { AuthenticatedRequest } from './middlewares/auth'

export class HttpError extends AppError {}

export function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req as AuthenticatedRequest, res, next).catch(next)
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: 'not_found', message: 'Rota não encontrada' })
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.code, message: err.message })
  }
  if (err && typeof err === 'object' && 'name' in err && err.name === 'MulterError') {
    const message = 'message' in err && typeof err.message === 'string' ? err.message : 'Erro no upload'
    return res.status(422).json({ error: 'validation_error', message })
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_request', message: 'JSON inválido' })
  }
  console.error('erro inesperado', err)
  res.status(500).json({ error: 'internal_error', message: 'Erro interno' })
}
