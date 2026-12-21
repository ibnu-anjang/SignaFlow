import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/server/crypto';
import { ensureSystemLayouts, SYSTEM_LAYOUT_PRESETS } from '../src/server/layout-presets';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.ADMIN_SEED_EMAIL || 'admin@signaflow.local';
  const adminPassword = process.env.ADMIN_SEED_PASSWORD || 'AdminSignaFlow2026!';
  const adminHash = await hashPassword(adminPassword);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminHash,
      fullName: 'SignaFlow Administrator',
      role: 'ADMIN',
      isActive: true,
    },
  });

  const operatorEmail = process.env.OPERATOR_SEED_EMAIL || 'operator@signaflow.local';
  const operatorPassword = process.env.OPERATOR_SEED_PASSWORD || 'OperatorSignaFlow2026!';
  const operatorHash = await hashPassword(operatorPassword);

  const operator = await prisma.user.upsert({
    where: { email: operatorEmail },
    update: {},
    create: {
      email: operatorEmail,
      passwordHash: operatorHash,
      fullName: 'Operator Lapangan Golf',
      role: 'OPERATOR',
      isActive: true,
    },
  });

  await ensureSystemLayouts(prisma);

  console.log(`Seeded admin: ${admin.email} (${admin.id})`);
  console.log(`Seeded operator: ${operator.email} (${operator.id})`);
  console.log(`Seeded ${SYSTEM_LAYOUT_PRESETS.length} system ScreenLayouts + LayoutZones.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
