import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __signaflowPrisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.__signaflowPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__signaflowPrisma = prisma;
}
