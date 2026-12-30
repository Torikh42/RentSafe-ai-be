# 🚀 RentSafe AI — Backend Implementation Plan

> **Stack:** Hono + Cloudflare Workers + Better Auth (Google OAuth) + Drizzle ORM + Neon PostgreSQL + Cloudflare Hyperdrive + Cloudinary + Sentry & evlog
> **Dokumen Referensi:** `Geost_RentSafeAI.md`
> **Last Updated:** 24 December 2026

---

## 📋 Daftar Fitur (Berdasarkan Kondisi Codebase Aktual)

| #   | Fitur                                                                                   | Status       | Priority |
| --- | --------------------------------------------------------------------------------------- | ------------ | -------- |
| 1   | **Authentication & Authorization** (Google OAuth, Role-based)                           | ✅ Selesai   | P0       |
| 2   | **Property Management** (CRUD, Search, Keyset Pagination)                               | ✅ Selesai   | P0       |
| 3   | **Smart Contract Generation** (AI-powered + Fairness Score)                             | ✅ Selesai   | P0       |
| 4   | **Booking & Rental Lifecycle**                                                          | ✅ Selesai   | P0       |
| 5   | **Escrow & Settlement System** (Midtrans + Webhook)                                     | ✅ Selesai   | P1       |
| 6   | **AI Property Inspection** (Gemini Vision API)                                          | ✅ Selesai   | P0       |
| 7   | **Dispute Resolution** (2-Round AI Arbitration + Admin)                                 | ✅ Selesai   | P1       |
| 8   | **File Storage** (Cloudinary signed upload/delete)                                      | ✅ Selesai   | P0       |
| 9   | **User Statistics** (`GET /api/statistics`)                                             | ✅ Selesai   | P2       |
| 10  | **Observability & Hardening** (Sentry, evlog, Health, Rate Limit, Timeouts, DB Cleanup) | ✅ Selesai   | P1       |
| 11  | **Landlord Subscription System** (Free/Pro)                                             | ❌ Belum ada | P2       |
| 12  | **Reputation System** (Two-way rating)                                                  | ❌ Belum ada | P2       |

---

## 🗺️ Phase-by-Phase Implementation

### **PHASE 1: Foundation & Core (Week 1-2)**

**Goal:** Authentication, User Management, Property CRUD, Cloudinary Storage

#### **1.1 Authentication & Authorization** ✅ Setup Dasar

**Files:**

- `src/modules/auth/` (sudah ada)
- `src/db/schema.ts` → `users`, `session`, `account`, `verification` (sudah ada)

**Tasks:**

- [x] Setup Better Auth dengan Google OAuth
- [ ] Tambah field `role` (tenant/landlord/admin) ke Better Auth user creation
- [ ] Setup middleware `requireRole()` untuk role-based access
- [ ] Endpoint: `GET /api/me` — get current user with role
- [ ] Endpoint: `PATCH /api/users/me` — update profile, role selection

**Dependencies:** Sudah lengkap

---

#### **1.2 Property Management** 🏠

**Files:**

- `src/modules/properties/`
- `src/db/schema.ts` → `properties` (sudah ada)

**Current Schema:**

```typescript
properties: (id,
  name,
  address,
  price,
  description,
  available,
  landlordId,
  createdAt,
  updatedAt);
```

**Tasks:**

- [ ] Endpoint: `GET /api/properties` — list all (with pagination)
- [ ] Endpoint: `GET /api/properties/:id` — detail
- [ ] Endpoint: `POST /api/properties` — create (landlord only)
- [ ] Endpoint: `PATCH /api/properties/:id` — update (owner only)
- [ ] Endpoint: `DELETE /api/properties/:id` — delete (owner only)
- [ ] Endpoint: `GET /api/properties/my` — list landlord's properties
- [ ] Tambah field ke schema: `rooms` (integer), `type` (kos/apartment), `facilities` (text[]), `images` (text[])

**Dependencies:** Auth module (1.1)

---

#### **1.3 File Storage — Cloudinary** 📦

**Files:**

- `src/services/cloudinary.service.ts` (sudah ada)
- `src/modules/uploads/` (tidak wajib jika upload di-handle langsung di resource handler)

**Tasks:**

- [x] Setup Cloudinary config & service
- [x] Implement image upload logic for properties
- [ ] Endpoint khusus: `POST /api/uploads` (Opsional, jika ingin general upload)
- [ ] Validasi file type (hanya images: jpg, png, webp)
- [ ] Validasi file size (max 5MB per file)

**Dependencies:** Cloudinary Account

---

### **PHASE 2: Rental Lifecycle (Week 3-4)**

**Goal:** Booking → Contract → Escrow → Move-in/Move-out

#### **2.1 Booking & Rental Agreement** 📝

**Files:**

- `src/modules/bookings/` (sudah ada, perlu diperluas)
- `src/db/schema.ts` → `bookings`, `contracts` (baru)

**Schema Additions:**

```typescript
contracts: {
  id, propertyId, tenantId, landlordId,
  startDate, endDate, depositAmount, monthlyRent,
  contractText (text), fairnessScore (integer),
  status: 'draft' | 'pending_signature' | 'active' | 'expired' | 'terminated',
  signedByTenant (boolean), signedByLandlord (boolean),
  signedAt (timestamp), expiresAt (timestamp),
  createdAt, updatedAt
}
```

**Tasks:**

- [ ] Endpoint: `POST /api/bookings/:id/accept` — landlord accept booking
- [ ] Endpoint: `POST /api/bookings/:id/reject` — landlord reject booking
- [ ] Endpoint: `POST /api/bookings/:id/cancel` — tenant cancel
- [ ] Endpoint: `GET /api/bookings/my` — list user's bookings (tenant & landlord view)
- [ ] Setup contract schema
- [ ] Endpoint: `POST /api/contracts/generate` — trigger AI contract generation
- [ ] Endpoint: `GET /api/contracts/:id` — get contract detail
- [ ] Endpoint: `POST /api/contracts/:id/sign` — sign contract (both parties)

**Dependencies:** Property (1.2), Auth (1.1)

---

#### **2.2 Smart Contract Generation — AI** 🤖

**Files:**

- `src/services/ai.service.ts` (baru)
- `src/modules/contracts/` (baru)

**AI Integration:**

- Provider: Google Gemini API / OpenRouter
- Model: Gemini 2.0 Flash (untuk teks generation)
- Prompt: Generate KUHPerdata-compliant contract berdasarkan property details

**Tasks:**

- [ ] Setup AI service (`ai.service.ts`) — wrapper untuk Gemini/OpenRouter
- [ ] Create contract template system (dengan placeholders)
- [ ] Implement `generateContract()` — call AI dengan property + user data
- [ ] Implement `analyzeFairness()` — AI score contract fairness
- [ ] Implement `summarizeContract()` — AI generate plain language summary
- [ ] Endpoint: `POST /api/contracts/:id/regenerate` — regenerate with new terms
- [ ] Endpoint: `GET /api/contracts/:id/fairness` — get fairness score & explanation

**Dependencies:** Contract schema (2.1), AI API key

---

#### **2.3 AI Property Inspection — Gemini Vision** 📸

**Files:**

- `src/modules/inspections/` (baru)
- `src/db/schema.ts` → `inspections`, `inspection_items` (baru)

**Schema Additions:**

```typescript
inspections: {
  id, contractId, propertyId,
  type: 'check_in' | 'check_out',
  status: 'pending' | 'analyzing' | 'completed' | 'failed',
  totalPhotos (integer),
  aiReport (json), // AI-generated report
  damages (json), // Array of detected damages
  createdAt, completedAt
}

inspection_items: {
  id, inspectionId,
  photoUrl (text),
  roomType (text), // bedroom, bathroom, kitchen, etc
  description (text),
  condition: 'good' | 'minor_damage' | 'major_damage',
  severityScore (integer), // 0-100
  estimatedRepairCost (integer),
  aiNotes (text),
  createdAt
}
```

**Tasks:**

- [ ] Setup inspection schema
- [ ] Endpoint: `POST /api/inspections` — create inspection (auto saat contract signed)
- [ ] Endpoint: `POST /api/inspections/:id/photos` — upload photo (ke Cloudinary)
- [ ] Endpoint: `GET /api/inspections/:id` — get inspection status & results
- [ ] Endpoint: `POST /api/inspections/:id/analyze` — trigger AI analysis
- [ ] Implement `analyzePhoto()` — Gemini Vision API call
  - Detect damage (scratches, stains, cracks, etc)
  - Assign severity score
  - Estimate repair cost
  - Generate description
- [ ] Implement `generateInspectionReport()` — compile all photos into report
- [ ] Endpoint: `POST /api/inspections/:id/compare` — compare check-in vs check-out
  - AI side-by-side analysis
  - Identify new damages vs pre-existing
  - Distinguish normal wear vs actual damage
  - Calculate deduction recommendations

**Dependencies:** Cloudinary storage (1.3), Contract (2.1), AI service (2.2)

---

### **PHASE 3: Escrow & Payments (Week 5-6)**

**Goal:** Midtrans Integration, Escrow Management, Auto-disbursement

#### **3.1 Payment & Escrow System** 💰

**Files:**

- `src/modules/payments/` (baru)
- `src/services/midtrans.service.ts` (baru)
- `src/db/schema.ts` → `payments`, `escrows` (baru)

**Schema Additions:**

```typescript
escrows: {
  id, contractId,
  amount (integer), // deposit amount
  fee (integer), // 2.5% platform fee
  status: 'pending' | 'held' | 'disbursing' | 'released' | 'refunded',
  midtransOrderId (text),
  paymentUrl (text),
  releasedAt (timestamp),
  releasedTo (text), // 'tenant' or 'landlord'
  releaseReason (text),
  createdAt, updatedAt
}

payments: {
  id, escrowId,
  type: 'deposit' | 'rent' | 'refund' | 'deduction',
  amount (integer),
  status: 'pending' | 'success' | 'failed',
  midtransTransactionId (text),
  paymentMethod (text),
  paidAt (timestamp),
  createdAt
}
```

**Tasks:**

- [x] Setup Midtrans API integration (`midtrans.service.ts`)
  - Create payment request
  - Handle webhook notifications
  - Disbursement API (untuk release escrow)
- [x] Setup escrow schema
- [ ] Endpoint: `POST /api/escrows` — create escrow (saat contract signed)
- [ ] Endpoint: `GET /api/escrows/:id` — get escrow status
- [x] Endpoint: `POST /api/escrows/:id/pay` — initiate payment (get Midtrans payment URL)
- [x] Endpoint: `POST /api/webhooks/midtrans` — handle Midtrans payment callbacks
- [ ] Implement `releaseEscrow()` — auto-disburse berdasarkan AI verdict
- [ ] Implement `refundEscrow()` — refund ke tenant jika tidak ada damage
- [ ] Implement `deductEscrow()` — deduct untuk landlord jika ada damage
- [ ] Endpoint: `GET /api/payments/my` — list user's payments

**Dependencies:** Contract (2.1), Midtrans API credentials

---

#### **3.2 Landlord Subscription System** 💳

**Files:**

- `src/modules/subscriptions/` (baru)
- `src/db/schema.ts` → `subscriptions` (baru)

**Schema Additions:**

```typescript
subscriptions: {
  id, userId,
  plan: 'free' | 'pro',
  status: 'active' | 'cancelled' | 'expired',
  startedAt, expiresAt,
  midtransSubscriptionId (text),
  createdAt, updatedAt
}
```

**Tasks:**

- [ ] Setup subscription schema
- [ ] Implement middleware `requireSubscription()` — check if landlord can access premium features
- [ ] Endpoint: `POST /api/subscriptions/upgrade` — upgrade to Pro (IDR 49,000/month)
- [ ] Endpoint: `GET /api/subscriptions/me` — get current subscription
- [ ] Endpoint: `POST /api/subscriptions/cancel` — cancel subscription
- [ ] Endpoint: `POST /api/webhooks/midtrans/subscription` — handle subscription payment
- [ ] Implement feature gating:
  - Free: max 2 properties
  - Pro: unlimited properties, verified badge, bulk management

**Dependencies:** Midtrans subscription API, User (1.1)

---

### **PHASE 4: Dispute Resolution (Week 7-8)**

**Goal:** AI Arbitration, Evidence Management, Verdict System

#### **4.1 Dispute Management** ⚖️

**Files:**

- `src/modules/disputes/` (baru)
- `src/db/schema.ts` → `disputes`, `dispute_messages`, `dispute_evidence` (baru)

**Schema Additions:**

```typescript
disputes: {
  id, contractId, inspectionId,
  initiatedBy (text), // userId
  status: 'open' | 'mediating' | 'verdict_given' | 'accepted' | 'escalated' | 'closed',
  aiVerdict (json),
  aiVerdictReason (text),
  confidenceScore (integer), // 0-100
  acceptedByTenant (boolean),
  acceptedByLandlord (boolean),
  escalatedAt (timestamp),
  resolvedAt (timestamp),
  createdAt, updatedAt
}

dispute_messages: {
  id, disputeId,
  userId,
  message (text),
  attachments (text[]), // URLs
  createdAt
}

dispute_evidence: {
  id, disputeId,
  submittedBy (text), // userId
  evidenceType: 'photo' | 'document' | 'message',
  url (text),
  description (text),
  createdAt
}
```

**Tasks:**

- [ ] Setup dispute schema
- [ ] Endpoint: `POST /api/disputes` — create dispute (from inspection mismatch)
- [ ] Endpoint: `GET /api/disputes/:id` — get dispute detail (with all messages & evidence)
- [ ] Endpoint: `POST /api/disputes/:id/message` — submit message/argument
- [ ] Endpoint: `POST /api/disputes/:id/evidence` — upload evidence
- [ ] Endpoint: `POST /api/disputes/:id/mediate` — trigger AI mediation
- [ ] Implement `generateVerdict()` — AI analyze semua evidence:
  - Retrieve contract terms
  - Compare check-in vs check-out photos
  - Analyze message history
  - Reference legal precedents
  - Calculate fair deduction
  - Generate detailed justification
- [ ] Endpoint: `POST /api/disputes/:id/accept` — accept verdict (both parties)
- [ ] Endpoint: `POST /api/disputes/:id/reject` — reject verdict → escalate
- [ ] Implement `autoReleaseEscrow()` — trigger escrow release setelah verdict accepted

**Dependencies:** Inspection (2.3), Escrow (3.1), AI service (2.2)

---

### **PHASE 5: Dashboard & Analytics (Week 9-10)**

**Goal:** User Dashboard, Property Analytics, Reputation System

#### **5.1 User Dashboard & Analytics** 📊

**Files:**

- `src/modules/dashboard/` (baru)

**Tasks:**

- [ ] Endpoint: `GET /api/dashboard/tenant` — tenant dashboard data
  - Active contracts
  - Upcoming payments
  - Inspection status
  - Dispute status
- [ ] Endpoint: `GET /api/dashboard/landlord` — landlord dashboard data
  - Property overview
  - Occupancy rate
  - Revenue summary
  - Pending approvals
  - Subscription status
- [ ] Endpoint: `GET /api/dashboard/analytics/property/:id` — property-specific analytics
  - Occupancy history
  - Revenue trends
  - Inspection history
  - Tenant turnover

**Dependencies:** Semua module sebelumnya

---

#### **5.2 Reputation System** ⭐

**Files:**

- `src/db/schema.ts` → `reviews` (baru)

**Schema Additions:**

```typescript
reviews: {
  (id,
    contractId,
    reviewerId(
      text,
    ), // userId
    revieweeId(
      text,
    ), // userId
    rating(
      integer,
    ), // 1-5
    comment(text),
    createdAt);
}
```

**Tasks:**

- [ ] Setup review schema
- [ ] Endpoint: `POST /api/reviews` — submit review (after contract ends)
- [ ] Endpoint: `GET /api/users/:id/reputation` — get user's reputation score
- [ ] Endpoint: `GET /api/users/:id/reviews` — list user's reviews
- [ ] Implement `calculateReputation()` — aggregate ratings, weighted average
- [ ] Add reputation score ke `GET /api/users/:id` response

**Dependencies:** Contract (2.1), User (1.1)

---

### **PHASE 6: Performance & Polish (Week 11-12)**

**Goal:** Email Notifications, Reminders, Bug Fixes, Performance

#### **6.1 Performance, Observability & Hardening** ✅ Selesai

**Tasks:**

- [x] Setup rate limiting (Better Auth + per-isolate middleware untuk endpoint non-auth)
- [x] Outbound HTTP timeouts (`AbortSignal.timeout` untuk Cloudinary & Midtrans) dan AI fallback runner (`abortSignal`, `totalBudgetMs`, `maxRetries: 0`, fast-fail `400`/`401`/`403`)
- [x] Request-scoped `pg.Client` cleanup via `AsyncLocalStorage` dan `ctx.waitUntil`
- [x] Setup error monitoring & tracing (Sentry + `evlog` wide events + Uptime Monitor `/health` & `/health/ready`)
- [x] API documentation terintegrasi (`bun run openapi:generate` / `openapi:check`)
- [x] Constant-time Midtrans webhook signature verification + atomic transaction row lock (`FOR UPDATE`)
- [x] Unit/seam test suites terisolasi untuk seluruh modul inti
- [ ] Setup caching untuk frequently-accessed data (dashboard, property list)
- [ ] Load testing & real-DB integration tests untuk transaksi/locking
- [ ] Global cross-PoP rate limiting (Cloudflare Rate Limiting binding atau Durable Object)

---

## 🗃️ Complete Database Schema (Final)

```
users
├── id, name, email, emailVerified, image, password
├── role: 'tenant' | 'landlord' | 'admin'
├── createdAt, updatedAt

session, account, verification (Better Auth)

properties
├── id, name, address, price, description, available
├── landlordId → users.id
├── rooms, type: 'kos' | 'apartment'
├── facilities (text[]), images (text[])
├── createdAt, updatedAt

bookings
├── id, propertyId → properties.id, userId → users.id
├── startDate, endDate
├── status: 'pending' | 'approved' | 'rejected' | 'completed'
├── createdAt, updatedAt

contracts
├── id, propertyId → properties.id, tenantId → users.id, landlordId → users.id
├── startDate, endDate, depositAmount, monthlyRent
├── contractText, fairnessScore, status
├── signedByTenant, signedByLandlord, signedAt, expiresAt
├── createdAt, updatedAt

inspections
├── id, contractId → contracts.id, propertyId → properties.id
├── type: 'check_in' | 'check_out'
├── status: 'pending' | 'analyzing' | 'completed' | 'failed'
├── totalPhotos, aiReport (json), damages (json)
├── createdAt, completedAt

inspection_items
├── id, inspectionId → inspections.id
├── photoUrl, roomType, description
├── condition: 'good' | 'minor_damage' | 'major_damage'
├── severityScore, estimatedRepairCost, aiNotes
├── createdAt

escrows
├── id, contractId → contracts.id
├── amount, fee, status
├── midtransOrderId, paymentUrl
├── releasedAt, releasedTo, releaseReason
├── createdAt, updatedAt

payments
├── id, escrowId → escrows.id
├── type: 'deposit' | 'rent' | 'refund' | 'deduction'
├── amount, status, midtransTransactionId
├── paymentMethod, paidAt, createdAt

subscriptions
├── id, userId → users.id
├── plan: 'free' | 'pro', status
├── startedAt, expiresAt, midtransSubscriptionId
├── createdAt, updatedAt

disputes
├── id, contractId → contracts.id, inspectionId → inspections.id
├── initiatedBy → users.id
├── status, aiVerdict (json), aiVerdictReason, confidenceScore
├── acceptedByTenant, acceptedByLandlord
├── escalatedAt, resolvedAt, createdAt, updatedAt

dispute_messages
├── id, disputeId → disputes.id
├── userId → users.id, message, attachments (text[])
├── createdAt

dispute_evidence
├── id, disputeId → disputes.id
├── submittedBy → users.id, evidenceType, url, description
├── createdAt

reviews
├── id, contractId → contracts.id
├── reviewerId → users.id, revieweeId → users.id
├── rating (1-5), comment, createdAt

```

---

## 🔐 API Endpoints Summary (Aktual di `openapi.json`)

| Module            | Method   | Endpoint                                     | Access        | Status |
| ----------------- | -------- | -------------------------------------------- | ------------- | ------ |
| **System**        | GET      | `/health`                                    | Public        | ✅     |
|                   | GET      | `/health/ready`                              | Public        | ✅     |
| **Auth**          | POST/GET | `/api/auth/*`                                | Public        | ✅     |
| **Users**         | PATCH    | `/api/users/me`                              | Authenticated | ✅     |
|                   | GET      | `/api/users/:id/reputation`                  | Public        | ❌     |
| **Properties**    | GET      | `/api/properties`                            | Public        | ✅     |
|                   | GET      | `/api/properties/search`                     | Public        | ✅     |
|                   | GET      | `/api/properties/me`                         | Landlord      | ✅     |
|                   | GET      | `/api/properties/{id}`                       | Public        | ✅     |
|                   | POST     | `/api/properties`                            | Landlord      | ✅     |
|                   | PATCH    | `/api/properties/{id}`                       | Owner         | ✅     |
|                   | DELETE   | `/api/properties/{id}`                       | Owner         | ✅     |
| **Bookings**      | POST     | `/api/bookings`                              | Tenant        | ✅     |
|                   | GET      | `/api/bookings/my`                           | Authenticated | ✅     |
|                   | POST     | `/api/bookings/{id}/accept`                  | Landlord      | ✅     |
|                   | POST     | `/api/bookings/{id}/reject`                  | Landlord      | ✅     |
|                   | POST     | `/api/bookings/{id}/cancel`                  | Tenant        | ✅     |
| **Contracts**     | POST     | `/api/contracts/generate`                    | Authenticated | ✅     |
|                   | GET      | `/api/contracts/my`                          | Authenticated | ✅     |
|                   | GET      | `/api/contracts/{id}`                        | Parties       | ✅     |
|                   | POST     | `/api/contracts/{id}/sign`                   | Parties       | ✅     |
|                   | GET      | `/api/contracts/{id}/fairness`               | Parties       | ✅     |
| **Statistics**    | GET      | `/api/statistics`                            | Authenticated | ✅     |
| **Inspections**   | POST     | `/api/inspections/analyze`                   | Landlord      | ✅     |
|                   | GET      | `/api/inspections/property/{propertyId}`     | Parties       | ✅     |
|                   | POST     | `/api/inspections/{id}/compare`              | Landlord      | ✅     |
| **Escrows**       | POST     | `/api/escrows/{contractId}/pay`              | Tenant        | ✅     |
|                   | GET      | `/api/escrows/my`                            | Authenticated | ✅     |
|                   | GET      | `/api/escrows/{escrowId}`                    | Parties/Admin | ✅     |
|                   | POST     | `/api/escrows/{escrowId}/propose-settlement` | Landlord      | ✅     |
|                   | POST     | `/api/escrows/{escrowId}/accept-settlement`  | Tenant        | ✅     |
| **Payments**      | GET      | `/api/payments/my`                           | Authenticated | ✅     |
| **Webhooks**      | POST     | `/api/webhooks/midtrans`                     | System        | ✅     |
| **Disputes**      | POST     | `/api/disputes`                              | Parties       | ✅     |
|                   | GET      | `/api/disputes/my`                           | Authenticated | ✅     |
|                   | GET      | `/api/disputes/{id}`                         | Parties/Admin | ✅     |
|                   | POST     | `/api/disputes/{id}/messages`                | Parties       | ✅     |
|                   | POST     | `/api/disputes/{id}/evidence`                | Parties       | ✅     |
|                   | POST     | `/api/disputes/{id}/mediate`                 | Parties       | ✅     |
|                   | POST     | `/api/disputes/{id}/accept`                  | Parties       | ✅     |
|                   | POST     | `/api/disputes/{id}/reject`                  | Parties       | ✅     |
|                   | POST     | `/api/disputes/{id}/admin-resolve`           | Admin         | ✅     |
| **Subscriptions** | POST/GET | `/api/subscriptions/*`                       | Landlord      | ❌     |
| **Reviews**       | POST/GET | `/api/reviews`, `/api/users/:id/reviews`     | Parties/Pub   | ❌     |

---

## 🛠️ Services (Cross-Module)

| Service               | File                                    | Purpose                                      |
| --------------------- | --------------------------------------- | -------------------------------------------- |
| **AI Models Runner**  | `src/services/ai-models.ts`             | Shared Gemini fallback, timeout, fast-fail   |
| **AI Service**        | `src/services/ai.service.ts`            | Contract generation & fairness scoring       |
| **Inspection AI**     | `src/services/inspection-ai.service.ts` | Gemini Vision analysis & comparison          |
| **Dispute AI**        | `src/services/dispute-ai.service.ts`    | Bounded 2-round arbitration & amount clamp   |
| **Inspections**       | `src/services/inspections.service.ts`   | Inspection orchestration & persistence       |
| **Cloudinary**        | `src/services/cloudinary.service.ts`    | Image upload/destroy with 15s timeout        |
| **Cloudinary Signer** | `src/services/cloudinary-signer.ts`     | Request signing & public ID sanitization     |
| **Midtrans**          | `src/services/midtrans.service.ts`      | Snap API (10s timeout) & timing-safe webhook |
| **Settlement**        | `src/services/settlement.service.ts`    | Atomic ledger-based escrow settlement        |
| **Payout**            | `src/services/payout.service.ts`        | Payout abstraction for escrow disbursement   |
| **Observability**     | `src/lib/observability/*`               | Sentry Workers SDK & evlog wide-event drain  |
| **Reputation**        | _(belum ada)_                           | Calculate user scores (backlog P2)           |

---

## 🔑 Environment Variables (Final)

```env
# Database (production uses env.HYPERDRIVE binding)
DATABASE_URL=postgres://...

# Auth
BETTER_AUTH_SECRET=...
BETTER_AUTH_URL=https://...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...

# Frontend (comma-separated CORS allowlist)
FRONTEND_URLS=https://app.rentsafe.ai

# AI (Google Gemini via @ai-sdk/google)
GOOGLE_GENERATIVE_AI_API_KEY=...

# Storage (Cloudinary)
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...

# Payment (Midtrans)
MIDTRANS_SERVER_KEY=...
MIDTRANS_IS_PRODUCTION=false

# Observability (Sentry + evlog, optional in dev/test/CI)
SENTRY_DSN=
SENTRY_ENVIRONMENT=production
SENTRY_TRACES_SAMPLE_RATE=0.05
SENTRY_RELEASE=

# Deploy & Sourcemap Upload
SENTRY_ORG=
SENTRY_PROJECT=rentsafe-ai-be
SENTRY_AUTH_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=

# General
NODE_ENV=production
```

---

## 📅 Timeline Summary

| Phase                              | Duration   | Deliverables                       |
| ---------------------------------- | ---------- | ---------------------------------- |
| **Phase 1: Foundation**            | Week 1-2   | Auth, Properties, Cloudinary       |
| **Phase 2: Rental Lifecycle**      | Week 3-4   | Contracts, Bookings, AI Inspection |
| **Phase 3: Escrow & Payments**     | Week 5-6   | Midtrans, Escrow, Subscriptions    |
| **Phase 4: Dispute Resolution**    | Week 7-8   | AI Arbitration, Evidence System    |
| **Phase 5: Dashboard & Analytics** | Week 9-10  | Dashboards, Reputation System      |
| **Phase 6: Polish**                | Week 11-12 | Bug Fixes, Performance             |

---

## 🎯 Priority Legend

| Priority | Meaning                            | Action           |
| -------- | ---------------------------------- | ---------------- |
| **P0**   | Critical — MVP harus ada           | Kerjain dulu     |
| **P1**   | Important — Perlu untuk production | Phase berikutnya |
| **P2**   | Nice to have — Bisa ditunda        | Nanti saja       |

---

## ✅ Next Steps (Backlog Tersisa)

1. **[P1] Frontend Observability & Integration (`RentSafe-ai-fe`)**: ✅ selesai pada FE Waves 1-3 (`@sentry/nextjs`, OpenAPI SDK, SSR, RBAC guard, `DESIGN.md` SSOT & a11y).
2. **[P2] Reputation System**: schema `reviews`, `reputation.service.ts`, dan endpoint rating dua arah.
3. **[P2] Landlord Subscription System**: schema `subscriptions`, gating kuota properti Free/Pro, dan webhook subscription.
4. **[P2] Real-DB Integration Tests & Caching**: test PostgreSQL riil untuk row lock `FOR UPDATE`, serta cache/global rate limiting bila trafik meningkat.
