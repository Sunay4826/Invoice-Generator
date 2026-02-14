# Invoice Details Module (Cloudflare Workers + Hono + Prisma Accelerate)

Full-stack invoice details implementation with:
- Cloudflare Workers backend (Hono)
- Prisma ORM with Prisma Accelerate (runtime)
- Aiven PostgreSQL (direct schema/seed)
- React frontend with upgraded invoice UI

## Tech Stack
- Backend: Cloudflare Workers, Hono, Prisma
- Database: Aiven PostgreSQL + Prisma Accelerate
- Frontend: React, Vite, React Router

## Project Structure
- `/Users/sunayrevad/Desktop/MERU/backend`
- `/Users/sunayrevad/Desktop/MERU/frontend`

## Backend Setup
1. Install dependencies:
```bash
cd /Users/sunayrevad/Desktop/MERU/backend
npm install
```

2. Create migration env file:
```bash
cp .env.example .env
```

3. Fill in `.env`:
- `DATABASE_URL=prisma://...` (Accelerate URL)
- `DIRECT_URL=postgresql://...` (Aiven direct URL)

4. Generate Prisma client:
```bash
npm run db:generate
```

5. Push schema (creates tables):
```bash
npm run db:push
```

6. Seed sample invoice:
```bash
npm run db:seed
```

If `db:push` fails with `P1001`, fix Aiven network first:
- verify host/port in `DIRECT_URL`
- allow your current IP in Aiven service access rules

## Run Backend (Cloudflare Worker)
1. Create local worker vars file:
```bash
cp .dev.vars.example .dev.vars
```

2. Put your Accelerate URL in `.dev.vars` (`DATABASE_URL=prisma://...`).

3. Start worker dev:
```bash
npm run dev
```
Local backend URL: `http://localhost:8787`

## Deploy Worker
Set production secret and deploy:
```bash
wrangler secret put DATABASE_URL
npm run deploy
```

## Frontend Setup
1. Install dependencies:
```bash
cd /Users/sunayrevad/Desktop/MERU/frontend
npm install
```

2. Optional frontend env:
```bash
# /Users/sunayrevad/Desktop/MERU/frontend/.env
VITE_API_BASE_URL=http://localhost:8787
```

3. Run frontend:
```bash
npm run dev
```
Frontend URL: `http://localhost:5173`

## APIs
- `GET /api/invoices/:id`
- `POST /api/invoices/:id/payments`
- `POST /api/invoices/archive`
- `POST /api/invoices/restore`

## Business Rules
- `lineTotal = quantity * unitPrice`
- `total = sum(lineTotal)`
- `balanceDue = total - amountPaid`
- Reject overpayment
- Set `status = PAID` when balance reaches `0`
