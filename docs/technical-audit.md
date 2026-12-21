# PixForge AI CRM Technical Audit

Audit checkpoint: `f403f0a` plus local verification fixes.

## Fully working at the API level
- Administrator login, logout, HTTP-only JWT cookie sessions and protected route middleware
- Customer, Lead, Follow-up, Project, Task and Quotation CRUD where implemented
- Lead status history and Won-lead conversion with duplicate checks and idempotency
- Follow-up lifecycle history and completed/cancelled/rescheduled state transitions
- Project/customer/lead relationships and safe project archive state
- Task relationship validation and completion lifecycle
- Quotation line totals, KES totals, tax calculations and status history
- Real-record dashboard aggregates for customers, leads, follow-ups, projects, tasks and quotations
- Protected report summary and CSV exports
- Local unit/build/lint gates

## Fixed during this audit
- Follow-up Overdue/Today/Upcoming classification now uses Africa/Nairobi local-midnight boundaries
- Task overdue filtering uses the same Nairobi local-midnight boundary
- Project assigned-person, Lead and Customer references are validated
- Task assigned-person and related Customer/Lead/Project references are validated
- Repeated Task completion no longer rewrites completion timestamps
- Quotation acceptance is explicit, allowed only after Sent, and repeated acceptance is idempotent
- Accepted quotations reject data changes
- Quotation references use cryptographically random suffixes
- Password changes increment the JWT session version and clear the current cookie
- CSV exports neutralize spreadsheet formula-prefix characters
- Project search is connected to the API
- Quotation creation is available through a real customer and line-item form
- Dashboard UI now exposes project, task and accepted quotation values
- Task completion UI reports success and API errors

## Partially implemented
- Projects support milestones in data/API but lack milestone-only controls and dedicated milestone history UI
- Quotation printing uses browser print; server-side branded PDF generation is not implemented
- Inbox stores conversations and draft outbound messages but has no message timeline UI or provider send path
- AI has one audited draft endpoint but no provider abstraction implementation or review UI
- Notifications are persisted and readable but no scheduling worker executes reminder creation
- Reports have summary and CSV endpoints but no date-filtered frontend report views
- Project and task dashboard relationships are not covered by dedicated integration suites yet

## Placeholder or nonfunctional without external authorization
- Gmail, WhatsApp, Facebook Messenger and Instagram live integrations
- Message webhooks, provider signature validation and live delivery status
- AI provider API calls and live approved sending
- TikTok and X messaging support
- Notification delivery by email/push/WhatsApp and durable background scheduling
- Server-side PDF quotation generation

## Security findings
- Password hashes use bcrypt; cookies are HTTP-only, SameSite=Lax and Secure in configured HTTPS production mode
- JWT sessions expire after eight hours and password changes now revoke prior sessions
- All private API route groups use requireAuth
- Helmet, CORS allowlisting, JSON limits and rate limits are present
- CORS and cookie configuration still require production origin and HTTPS verification
- CSRF protection is not implemented. SameSite=Lax reduces ordinary cross-site cookie submission, but a controlled deployment should add an explicit origin/CSRF policy if cross-site form/browser clients are enabled
- Customer email/phone fields do not enforce global uniqueness, intentionally preserving existing customer behavior
- Mongoose reports duplicate Customer email/phone index declarations: existing behavior is not changed without a migration
- Secrets remain environment-only; no provider secret fields are returned by provider status endpoints

## Deployment limitations
- Official provider credentials and app review are unavailable
- No durable queue or scheduler is configured
- No live webhook signature verification exists
- No server-side PDF service exists
- Later Modules 7-15 need dedicated integration suites before claiming full database-level acceptance

## Test record
- Final isolated acceptance run: 20/20 tests passed across two test files
- Acceptance DB: strict isolated `pixforge_accept_<22hex>` database and dropped after the run
- Default unit/API run: 14 passed; 6 MongoDB integration tests skipped because no acceptance flag/database is configured
- Full backend build passed
- Full frontend build passed
- Backend lint passed
- Frontend lint passed
- `pixforge_crm` was never selected for destructive test cleanup
