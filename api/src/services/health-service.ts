import { prisma } from '../repositories/prisma'

export async function checkHealth() {
  await prisma.$queryRaw`SELECT 1`
}
