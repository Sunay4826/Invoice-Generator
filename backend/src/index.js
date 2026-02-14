import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { PrismaClient } from '@prisma/client/edge';
import { withAccelerate } from '@prisma/extension-accelerate';

const app = new Hono();

app.use('/api/*', cors());

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const parseInvoiceId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
};

const toIsoDate = (value) => new Date(value).toISOString().slice(0, 10);
const fromIsoDate = (isoDate) => new Date(`${isoDate}T00:00:00.000Z`);

const getPrisma = (databaseUrl) => new PrismaClient({ datasourceUrl: databaseUrl }).$extends(withAccelerate());
const SESSION_TTL_DAYS = 7;

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const seedIfEmpty = async (prisma) => {
  const count = await prisma.invoice.count();
  if (count > 0) return;

  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-001',
      customerName: 'Acme Retail Co.',
      issueDate: fromIsoDate('2026-02-01'),
      dueDate: fromIsoDate('2026-02-20'),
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
      paymentDate: fromIsoDate('2026-02-05')
    }
  });
};

const ensureDatabaseReady = async (prisma) => {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      to_regclass('"Invoice"')::text      AS invoice_table,
      to_regclass('"InvoiceLine"')::text  AS invoice_line_table,
      to_regclass('"Payment"')::text      AS payment_table,
      to_regclass('"UserAccount"')::text  AS user_table,
      to_regclass('"AuthSession"')::text  AS session_table
  `);

  const info = rows?.[0] || {};
  const missing = [
    !info.invoice_table && 'Invoice',
    !info.invoice_line_table && 'InvoiceLine',
    !info.payment_table && 'Payment',
    !info.user_table && 'UserAccount',
    !info.session_table && 'AuthSession'
  ].filter(Boolean);

  if (missing.length > 0) {
    const error = new Error(`Database schema is incomplete. Missing tables: ${missing.join(', ')}`);
    error.code = 'DB_SCHEMA_MISSING';
    throw error;
  }

  await seedIfEmpty(prisma);
};

const hashPassword = async (password) => {
  const data = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

const generateToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

const getAuthToken = (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
};

const getSessionUser = async (prisma, token) => {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT u."id", u."name", u."email"
     FROM "AuthSession" s
     JOIN "UserAccount" u ON u."id" = s."userId"
     WHERE s."token" = $1 AND s."expiresAt" > NOW()
     LIMIT 1`,
    token
  );
  return rows?.[0] || null;
};

const getOverdueMeta = (invoice) => {
  const due = new Date(invoice.dueDate);
  const now = new Date();
  due.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);
  const msDiff = now.getTime() - due.getTime();
  const daysOverdue = msDiff > 0 ? Math.floor(msDiff / (1000 * 60 * 60 * 24)) : 0;
  const isOverdue = invoice.status !== 'PAID' && daysOverdue > 0;
  return { isOverdue, daysOverdue: isOverdue ? daysOverdue : 0 };
};

const mapInvoice = (invoice) => ({
  id: invoice.id,
  invoiceNumber: invoice.invoiceNumber,
  customerName: invoice.customerName,
  issueDate: toIsoDate(invoice.issueDate),
  dueDate: toIsoDate(invoice.dueDate),
  status: invoice.status,
  total: roundMoney(invoice.total),
  amountPaid: roundMoney(invoice.amountPaid),
  balanceDue: roundMoney(invoice.balanceDue),
  isArchived: Boolean(invoice.isArchived),
  ...getOverdueMeta(invoice)
});

const recalculateInvoiceTotals = async (prisma, invoiceId) => {
  const lines = await prisma.invoiceLine.findMany({
    where: { invoiceId },
    select: { id: true, quantity: true, unitPrice: true }
  });

  for (const line of lines) {
    const lineTotal = roundMoney(Number(line.quantity) * Number(line.unitPrice));
    await prisma.invoiceLine.update({
      where: { id: line.id },
      data: { lineTotal }
    });
  }

  const refreshedLines = await prisma.invoiceLine.findMany({
    where: { invoiceId },
    select: { lineTotal: true }
  });
  const payments = await prisma.payment.findMany({
    where: { invoiceId },
    select: { amount: true }
  });

  const total = roundMoney(refreshedLines.reduce((sum, line) => sum + Number(line.lineTotal), 0));
  const amountPaid = roundMoney(payments.reduce((sum, payment) => sum + Number(payment.amount), 0));
  const balanceDue = roundMoney(Math.max(total - amountPaid, 0));
  const status = balanceDue === 0 ? 'PAID' : 'DRAFT';

  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { total, amountPaid, balanceDue, status }
  });
};

const getInvoiceBundle = async (prisma, invoiceId) => {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return null;

  const lineItems = await prisma.invoiceLine.findMany({
    where: { invoiceId },
    orderBy: { id: 'asc' }
  });

  const payments = await prisma.payment.findMany({
    where: { invoiceId },
    orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }]
  });

  return {
    invoice: mapInvoice(invoice),
    lineItems: lineItems.map((line) => ({
      id: line.id,
      invoiceId: line.invoiceId,
      description: line.description,
      quantity: Number(line.quantity),
      unitPrice: roundMoney(line.unitPrice),
      lineTotal: roundMoney(line.lineTotal)
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      invoiceId: payment.invoiceId,
      amount: roundMoney(payment.amount),
      paymentDate: toIsoDate(payment.paymentDate)
    }))
  };
};

const computeLineTotals = (lineItems = []) => {
  return lineItems.map((line) => {
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const lineTotal = roundMoney(quantity * unitPrice);
    return {
      description: String(line.description || '').trim(),
      quantity,
      unitPrice,
      lineTotal
    };
  });
};

app.onError((err, c) => {
  console.error(err);

  if (err?.code === 'P2021') {
    return c.json({
      message: 'Database tables are missing. Run `npm run db:push` and `npm run db:seed` from /backend first.'
    }, 500);
  }

  if (err?.code === 'P1001') {
    return c.json({
      message: 'Cannot reach Aiven database. Verify DIRECT_URL host, port, and Aiven IP allow-list.'
    }, 500);
  }

  if (err?.code === 'P2010') {
    if (err?.meta?.code === '42501') {
      return c.json({
        message: 'Database role has no schema DDL permission. Run `npm run db:push` with a migration-capable connection.'
      }, 500);
    }
    if (err?.meta?.code === '42P01') {
      return c.json({
        message: 'Required tables are missing. Run `npm run db:push` then restart backend.'
      }, 500);
    }
    return c.json({
      message: 'Database query failed. Ensure schema bootstrap completed and restart the worker.'
    }, 500);
  }

  if (err?.code === 'DB_SCHEMA_MISSING') {
    return c.json({
      message: `${err.message}. Run \`npm run db:push\` in /backend and restart worker.`
    }, 500);
  }

  return c.json({ message: err?.message || 'Internal server error' }, 500);
});

app.get('/api/health', (c) => c.json({ ok: true, runtime: 'cloudflare-worker' }));

app.post('/api/auth/signup', async (c) => {
  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!name) return c.json({ message: 'Name is required' }, 400);
  if (!isValidEmail(email)) return c.json({ message: 'Valid email is required' }, 400);
  if (password.length < 6) return c.json({ message: 'Password must be at least 6 characters' }, 400);

  const existingRows = await prisma.$queryRawUnsafe(
    `SELECT "id" FROM "UserAccount" WHERE "email" = $1 LIMIT 1`,
    email
  );
  if (existingRows?.[0]) return c.json({ message: 'Email already registered' }, 409);

  const passwordHash = await hashPassword(password);
  const insertedRows = await prisma.$queryRawUnsafe(
    `INSERT INTO "UserAccount" ("name", "email", "passwordHash")
     VALUES ($1, $2, $3)
     RETURNING "id", "name", "email"`,
    name,
    email,
    passwordHash
  );
  const user = insertedRows[0];

  const token = generateToken();
  await prisma.$executeRawUnsafe(
    `INSERT INTO "AuthSession" ("userId", "token", "expiresAt")
     VALUES ($1, $2, NOW() + ($3 || ' days')::interval)`,
    user.id,
    token,
    String(SESSION_TTL_DAYS)
  );

  return c.json({ token, user }, 201);
});

app.post('/api/auth/login', async (c) => {
  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const body = await c.req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!isValidEmail(email)) return c.json({ message: 'Valid email is required' }, 400);
  if (!password) return c.json({ message: 'Password is required' }, 400);

  const userRows = await prisma.$queryRawUnsafe(
    `SELECT "id", "name", "email", "passwordHash" FROM "UserAccount" WHERE "email" = $1 LIMIT 1`,
    email
  );
  const user = userRows?.[0];
  if (!user) return c.json({ message: 'Invalid credentials' }, 401);

  const passwordHash = await hashPassword(password);
  if (passwordHash !== user.passwordHash) return c.json({ message: 'Invalid credentials' }, 401);

  const token = generateToken();
  await prisma.$executeRawUnsafe(
    `INSERT INTO "AuthSession" ("userId", "token", "expiresAt")
     VALUES ($1, $2, NOW() + ($3 || ' days')::interval)`,
    user.id,
    token,
    String(SESSION_TTL_DAYS)
  );

  return c.json({
    token,
    user: { id: user.id, name: user.name, email: user.email }
  });
});

app.use('/api/*', async (c, next) => {
  const path = c.req.path;
  if (path === '/api/health' || path.startsWith('/api/auth/')) {
    return next();
  }

  const token = getAuthToken(c.req.header('authorization'));
  if (!token) return c.json({ message: 'Unauthorized' }, 401);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);
  const user = await getSessionUser(prisma, token);
  if (!user) return c.json({ message: 'Unauthorized' }, 401);

  c.set('authUser', user);
  c.set('authToken', token);
  return next();
});

app.get('/api/auth/me', async (c) => {
  const token = getAuthToken(c.req.header('authorization'));
  if (!token) return c.json({ message: 'Unauthorized' }, 401);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);
  const user = await getSessionUser(prisma, token);
  if (!user) return c.json({ message: 'Unauthorized' }, 401);

  return c.json({ user });
});

app.post('/api/auth/logout', async (c) => {
  const token = getAuthToken(c.req.header('authorization'));
  if (!token) return c.json({ message: 'Unauthorized' }, 401);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);
  await prisma.$executeRawUnsafe(`DELETE FROM "AuthSession" WHERE "token" = $1`, token);
  return c.json({ ok: true });
});

app.get('/api/invoices', async (c) => {
  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const invoices = await prisma.invoice.findMany({
    orderBy: { id: 'desc' },
    select: {
      id: true,
      invoiceNumber: true,
      customerName: true,
      issueDate: true,
      dueDate: true,
      status: true,
      total: true,
      amountPaid: true,
      balanceDue: true,
      isArchived: true
    }
  });

  return c.json({
    invoices: invoices.map(mapInvoice)
  });
});

app.post('/api/invoices', async (c) => {
  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const body = await c.req.json().catch(() => ({}));
  const invoiceNumber = String(body.invoiceNumber || '').trim();
  const customerName = String(body.customerName || '').trim();
  const issueDate = body.issueDate || new Date().toISOString().slice(0, 10);
  const dueDate = body.dueDate || issueDate;
  const rawLineItems = Array.isArray(body.lineItems) ? body.lineItems : [];
  const preparedLines = computeLineTotals(rawLineItems);

  if (!invoiceNumber) return c.json({ message: 'invoiceNumber is required' }, 400);
  if (!customerName) return c.json({ message: 'customerName is required' }, 400);
  if (preparedLines.length === 0) return c.json({ message: 'At least one line item is required' }, 400);

  for (const line of preparedLines) {
    if (!line.description) return c.json({ message: 'Each line item must include description' }, 400);
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      return c.json({ message: 'Each line item quantity must be greater than 0' }, 400);
    }
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) {
      return c.json({ message: 'Each line item unitPrice must be 0 or greater' }, 400);
    }
  }

  const created = await prisma.invoice.create({
    data: {
      invoiceNumber,
      customerName,
      issueDate: fromIsoDate(issueDate),
      dueDate: fromIsoDate(dueDate),
      status: 'DRAFT',
      total: 0,
      amountPaid: 0,
      balanceDue: 0,
      isArchived: false
    }
  });

  for (const line of preparedLines) {
    await prisma.invoiceLine.create({
      data: {
        invoiceId: created.id,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal
      }
    });
  }

  await recalculateInvoiceTotals(prisma, created.id);
  const bundle = await getInvoiceBundle(prisma, created.id);
  return c.json(bundle, 201);
});

app.get('/api/invoices/:id', async (c) => {
  const invoiceId = parseInvoiceId(c.req.param('id'));
  if (!invoiceId) return c.json({ message: 'Invalid invoice id' }, 400);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true } });
  if (!invoice) return c.json({ message: 'Invoice not found' }, 404);

  await recalculateInvoiceTotals(prisma, invoiceId);
  const bundle = await getInvoiceBundle(prisma, invoiceId);

  return c.json(bundle);
});

app.post('/api/invoices/:id/payments', async (c) => {
  const invoiceId = parseInvoiceId(c.req.param('id'));
  if (!invoiceId) return c.json({ message: 'Invalid invoice id' }, 400);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true } });
  if (!invoice) return c.json({ message: 'Invoice not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const amount = Number(body.amount);
  const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10);

  if (!Number.isFinite(amount) || amount <= 0) {
    return c.json({ message: 'Payment amount must be greater than 0' }, 400);
  }

  await recalculateInvoiceTotals(prisma, invoiceId);

  const current = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { balanceDue: true }
  });

  const balanceDue = roundMoney(current.balanceDue);
  if (amount > balanceDue) {
    return c.json({ message: 'Payment amount cannot exceed balance due', balanceDue }, 400);
  }

  await prisma.payment.create({
    data: {
      invoiceId,
      amount: roundMoney(amount),
      paymentDate: fromIsoDate(paymentDate)
    }
  });

  await recalculateInvoiceTotals(prisma, invoiceId);
  const bundle = await getInvoiceBundle(prisma, invoiceId);

  return c.json(bundle, 201);
});

app.post('/api/invoices/archive', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const invoiceId = parseInvoiceId(body.id);
  if (!invoiceId) return c.json({ message: 'Invalid invoice id' }, 400);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const existing = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true } });
  if (!existing) return c.json({ message: 'Invoice not found' }, 404);

  await prisma.invoice.update({ where: { id: invoiceId }, data: { isArchived: true } });
  const bundle = await getInvoiceBundle(prisma, invoiceId);

  return c.json(bundle);
});

app.post('/api/invoices/restore', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const invoiceId = parseInvoiceId(body.id);
  if (!invoiceId) return c.json({ message: 'Invalid invoice id' }, 400);

  const prisma = getPrisma(c.env.DATABASE_URL);
  await ensureDatabaseReady(prisma);

  const existing = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true } });
  if (!existing) return c.json({ message: 'Invoice not found' }, 404);

  await prisma.invoice.update({ where: { id: invoiceId }, data: { isArchived: false } });
  const bundle = await getInvoiceBundle(prisma, invoiceId);

  return c.json(bundle);
});

export default app;
