import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const retentionDays = Math.max(1, Number(process.env.LOG_RETENTION_DAYS || 30));

async function main() {
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000);
  const res = await prisma.deviceLog.deleteMany({
    where: {
      level: 'INFO',
      createdAt: { lt: cutoff },
    },
  });
  console.log(`Cleaned ${res.count} INFO logs older than ${retentionDays} days.`);
}

main()
  .catch((err) => {
    console.error('Log cleanup failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
