import { Router } from 'express'
import { getTicketStats } from '../../services/stats-service'
import { requireAuth, requireRole } from '../middlewares/auth'

const router = Router()

router.get('/', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    const stats = await getTicketStats()
    res.json(stats)
  } catch (err) {
    next(err)
  }
})

export default router
