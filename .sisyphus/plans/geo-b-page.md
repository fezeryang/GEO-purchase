# GEO B Page Purchase Flow Plan

## TL;DR

> **Quick Summary**: Build a standalone, conversion-first GEO report purchase landing page (B page) with payment flow, resilient error handling, and automatic redirect to the A page after successful payment.
>
> **Deliverables**:
> - Standalone frontend project with GEO B page UI + purchase flow
> - Payment integration wiring (API calls, QR display, polling)
> - Local storage persistence and resume logic
> - SEO/meta and analytics hook points
> - Deployment config + usage documentation
>
> **Estimated Effort**: Medium
> **Parallel Execution**: YES - 2 waves
> **Critical Path**: Project scaffold -> Core flow + API integration -> Payment polling + redirect -> QA verification

---

## Context

### Original Request
Read product_require.md and create a work plan for implementing the GEO B page purchase flow.

### Interview Summary
**Key Discussions**:
- Standalone project (no existing codebase integration).
- Redirect to A page URL `https://georank.com.cn/c948f8c7-825d-489a-802d-6dec928aeb5c` with `order_id` query parameter by default.
- API schemas are assumed by planner and can be adjusted later.
- No new test framework; provide executable verification steps.
- Use Alipay desktop website payment flow per provided integration manual.
- Use provided UI/layout reference and partner logos.
- Partner logo wall: infinite horizontal scrolling via CSS keyframes, grayscale default, hover restores color and pauses animation, duplicate logo list to avoid gaps, responsive sizing/speed.
- Alipay parameters are pending; implement with placeholders/mocks until real values are available.

**Research Findings**:
- `product_require.md` defines detailed functional and non-functional requirements for page structure, flow, performance, security, analytics, and testing.
- `支付宝电脑网站支付技术集成手册.md` emphasizes async notify as source of truth; return_url is UX only; server-side signing/verification.
- `as_sample.html` provides visual language and layout reference (hero, bento grid, sticky CTA, animations).
- `logos/` contains partner logos (18 PNGs).

### Metis Review
**Identified Gaps** (addressed):
- Metis tool unavailable; performed manual gap review and applied defaults for API schema, analytics hooks, and redirect params.

---

## Work Objectives

### Core Objective
Deliver a standalone, conversion-optimized B page that guides users through purchase, handles payment states reliably, and redirects to the A page upon success.

### Concrete Deliverables
- Responsive B page UI with required sections and purchase CTA
- Expandable purchase form (email required, name/company optional)
- Alipay/WeChat payment selection with QR display
- Order creation, payment prepare, status polling, and verify flow
- Resilient error handling, retries, and timeout cancellation
- Local storage for form data, order state, attempts, and payment preference
- SEO/meta/OG tags and analytics/monitoring hooks
- Deployment config and usage docs
- Infinite scrolling partner logo wall with hover-to-pause + color restore

### Definition of Done
- [ ] Purchase flow works end-to-end in a mockable environment with status polling and redirect
- [ ] Required UI sections and copy are present and responsive
- [ ] Error states, retry rules, and timeout behavior match PRD
- [ ] Local persistence restores unfinished orders within 15 minutes
- [ ] Build output is static and deployable with documented envs

### Must Have
- 3-step flow (learn -> buy -> redirect) with visible CTA on first screen
- Trust elements (at least 2) in trust section
- Payment with Alipay and WeChat options
- Redirect to A page with `order_id` query param on success

### Must NOT Have (Guardrails)
- No backend implementation changes
- No storage of sensitive payment data on client
- No hidden extra steps beyond PRD flow
- Do not treat return_url as payment success; rely on verify/status APIs
- Do not hard-code sensitive keys or real merchant credentials

---

## Verification Strategy (MANDATORY)

### Test Decision
- **Infrastructure exists**: NO (standalone new project)
- **User wants tests**: Manual/agent-executable verification only
- **Framework**: none

### Automated Verification (Agent-Executable Only)

**Frontend/UI (Playwright skill)**
```
1. Launch dev server on http://localhost:5173 (or project default)
2. Verify hero section: heading + subheading + price 9.9 RMB visible
3. Click primary CTA to expand purchase form (no page navigation)
4. Fill email and select Alipay, agree to terms
5. Click Confirm Payment -> expect QR or payment step UI
6. Simulate payment success by mocking status API -> expect redirect to A page with order_id param
7. Screenshot: .sisyphus/evidence/geo-b-page-flow.png
```

**API Integration (Bash curl)**
```bash
# Mocked endpoints or local mock server
curl -s -X POST $API_BASE_URL/api/orders -H "Content-Type: application/json" \
  -d '{"email":"test@example.com"}' | jq '.order_id'
# Assert: order_id is non-empty

curl -s -X POST $API_BASE_URL/api/payment/prepare -H "Content-Type: application/json" \
  -d '{"order_id":"demo","method":"alipay"}' | jq '.qr_code_url,.pay_url'
# Assert: one of qr_code_url or pay_url exists
```

**Build Verification (Bash)**
```bash
npm install
npm run build
# Assert: build succeeds and outputs dist/
```

---

## Execution Strategy

### Parallel Execution Waves

Wave 1:
- Task 1: Project scaffold + baseline layout
- Task 2: Copywriting + visuals (icons/placeholders)

Wave 2:
- Task 3: Payment flow + API integration
- Task 4: Storage/state + error handling + resume logic

Wave 3:
- Task 5: SEO/analytics hooks + deployment config + docs

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|----------------------|
| 1 | None | 3,4,5 | 2 |
| 2 | None | 5 | 1 |
| 3 | 1 | 4,5 | 2 |
| 4 | 3 | 5 | 2 |
| 5 | 1,2,3,4 | None | None |

---

## TODOs

- [ ] 1. Scaffold standalone frontend project and base layout

  **What to do**:
  - Initialize Vite + React + TypeScript project
  - Set global styles, CSS variables, and layout grid
  - Create page skeleton with 4 required sections
  - Add partner logo wall section structure and placeholder assets

  **Must NOT do**:
  - Do not integrate backend code or server runtime

  **Recommended Agent Profile**:
  - **Category**: visual-engineering
    - Reason: layout, typography, and responsive design setup
  - **Skills**: [frontend-design]
    - frontend-design: deliver high-quality UI for conversion page
  - **Skills Evaluated but Omitted**:
    - web-artifacts-builder: not needed for single-page layout

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 2)
  - **Blocks**: Tasks 3, 4, 5
  - **Blocked By**: None

  **References**:
  - `product_require.md:31` - page structure and required elements
  - `product_require.md:146` - responsive and performance requirements
  - `product_require.md:331` - security constraints (client storage)
  - `as_sample.html:1` - layout/style reference for hero, grid, and CTA patterns
  - `logos/` - partner logo assets for trust section (all 18)

  **Acceptance Criteria**:
  - [ ] `npm install` and `npm run dev` starts local server
  - [ ] 4 sections are visible and ordered per PRD

- [ ] 2. Write conversion-focused copy and trust elements

  **What to do**:
  - Provide hero title/subtitle and 3-5 bullets
  - Add at least 2 trust elements (testimonial, stats, logos, refund)
  - Implement partner logo wall copy and placement
  - Add pricing highlight and CTA copy

  **Must NOT do**:
  - Avoid technical jargon; keep copy concise

  **Recommended Agent Profile**:
  - **Category**: writing
    - Reason: copywriting and trust messaging
  - **Skills**: [frontend-ui-ux]
    - frontend-ui-ux: balances UX clarity with conversion messaging
  - **Skills Evaluated but Omitted**:
    - internal-comms: not intended for marketing copy

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Task 5
  - **Blocked By**: None

  **References**:
  - `product_require.md:31` - value proposition requirements
  - `product_require.md:40` - trust building options
  - `product_require.md:410` - content requirements

  **Acceptance Criteria**:
  - [ ] Hero copy and bullet list present
  - [ ] At least two trust elements rendered

- [ ] 3. Implement purchase form and payment flow state machine

  **What to do**:
  - Add expandable form with email required, name/company optional
  - Implement payment method selection (Alipay/WeChat)
  - Create order via API, then prepare payment and display QR or pay URL
  - Poll payment status; handle success/failure/timeout
  - On success, verify and redirect to A page with order_id param

  **Must NOT do**:
  - Do not store sensitive payment data client-side
  - Do not allow duplicate payments for same order_id

  **Recommended Agent Profile**:
  - **Category**: unspecified-high
    - Reason: core business flow and async orchestration
  - **Skills**: [webapp-testing]
    - webapp-testing: ensure UI flow verification via Playwright
  - **Skills Evaluated but Omitted**:
    - git-master: no git operations required

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 2
  - **Blocks**: Task 4, Task 5
  - **Blocked By**: Task 1

  **References**:
  - `product_require.md:74` - main purchase flow
  - `product_require.md:93` - payment processing flow
  - `product_require.md:234` - payment integration requirements
  - `支付宝电脑网站支付技术集成手册.md:37` - async notify is authoritative; return_url is UX only

  **Acceptance Criteria**:
  - [ ] Form expands on CTA click, no page navigation
  - [ ] API calls follow create -> prepare -> poll -> verify sequence
  - [ ] Redirect uses A page URL with `order_id` query param

- [ ] 4. Implement persistence, retry rules, and error recovery

  **What to do**:
  - Persist form inputs and order state in localStorage/sessionStorage
  - Restore unfinished order if within 15 minutes; prompt user to resume
  - Retry network failures up to 3 times with backoff
  - Payment failure: show reason, allow switch payment method
  - Timeout after 15 minutes: cancel order, clear state

  **Must NOT do**:
  - Do not retain stale orders beyond 15 minutes

  **Recommended Agent Profile**:
  - **Category**: unspecified-high
    - Reason: state management + error recovery logic
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - webapp-testing: covered in Task 3 verification

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 2
  - **Blocks**: Task 5
  - **Blocked By**: Task 3

  **References**:
  - `product_require.md:114` - network error handling
  - `product_require.md:124` - payment failure handling
  - `product_require.md:134` - resume flow
  - `product_require.md:183` - local storage requirements

  **Acceptance Criteria**:
  - [ ] Refresh preserves form data and active order state
  - [ ] Network error retries capped at 3
  - [ ] Timeout cancels order and resets UI

- [ ] 5. Add SEO/meta tags, analytics hooks, and deployment docs

  **What to do**:
  - Add title/description/meta/OG/Twitter tags
  - Add lightweight analytics hooks for pageview, CTA click, pay success/fail
  - Provide README with env vars and deployment steps
  - Add deployment config (static hosting assumptions)
  - Document logo wall behavior (hover pause + grayscale)

  **Must NOT do**:
  - Do not hard-code analytics vendor SDKs

  **Recommended Agent Profile**:
  - **Category**: writing
    - Reason: documentation and SEO content
  - **Skills**: [frontend-ui-ux]
    - frontend-ui-ux: ensures tags and copy match UX
  - **Skills Evaluated but Omitted**:
    - internal-comms: not needed for docs

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3
  - **Blocks**: None
  - **Blocked By**: Tasks 1-4

  **References**:
  - `product_require.md:391` - SEO requirements
  - `product_require.md:402` - social media tags
  - `product_require.md:360` - analytics and monitoring

  **Acceptance Criteria**:
  - [ ] Meta/OG/Twitter tags render in HTML head
  - [ ] README documents env vars and deploy steps

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1-2 | `feat(ui): scaffold GEO B page layout and copy` | project source | `npm run dev` |
| 3-4 | `feat(flow): implement payment flow and state recovery` | src/ | `npm run dev` + mock API checks |
| 5 | `docs: add SEO tags and deployment notes` | README, config | `npm run build` |

---

## Success Criteria

### Verification Commands
```bash
npm install
npm run dev
npm run build
```

### Final Checklist
- [ ] All required sections exist and match PRD flow
- [ ] Payment flow supports Alipay/WeChat with QR or pay URL
- [ ] Redirect to A page includes `order_id` query param
- [ ] Error handling and resume logic meets PRD rules
- [ ] SEO/meta/analytics hooks present
