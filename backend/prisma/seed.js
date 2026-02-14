import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL
});

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const toDate = (isoDate) => new Date(`${isoDate}T00:00:00.000Z`);

async function main() {
  const existingCount = await prisma.invoice.count();
  if (existingCount > 0) {
    console.log('Seed skipped: invoices already exist.');
    return;
  }

  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-001',
      customerName: 'Acme Retail Co.',
      issueDate: toDate('2026-02-01'),
      dueDate: toDate('2026-02-20'),
      status: 'DRAFT',
      total: 0,
      amountPaid: 0,
      balanceDue: 0,
      isArchived: false
    }
  });

  const lines = [
    { description: 'Product discovery workshop', quantity: 1, unitPrice: 900 },
    { description: 'UI implementation sprint', quantity: 24, unitPrice: 75 },
    { description: 'API integration and QA', quantity: 12, unitPrice: 70 }
  ];

  for (const line of lines) {
    await prisma.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: roundMoney(line.quantity * line.unitPrice)
      }
    });
  }

  await prisma.payment.create({
    data: {
      invoiceId: invoice.id,
      amount: 500,
      paymentDate: toDate('2026-02-05')
    }
  });

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      total: 3540,
      amountPaid: 500,
      balanceDue: 3040,
      status: 'DRAFT'
    }
  });

  console.log('Seed complete.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
