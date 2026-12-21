# PixForge AI CRM Architecture

## Repository layout

- `client`: React, Vite, and TypeScript application
- `server`: Express, Mongoose, and TypeScript API
- `tests`: repository-level test material
- `docs`: architecture and operating documentation

## Request flow

Browser -> React service -> `/api` -> Express route -> Zod validation -> controller -> Mongoose -> MongoDB

Authentication is a signed HTTP-only cookie. Protected routes use the authentication middleware. Customer mutations create activity records.

## Milestone 1 models

- `User`: administrator identity and password hash
- `Customer`: customer profile and tags
- `BusinessSettings`: single primary business configuration
- `ActivityLog`: administrator mutation audit records

## Stage 2 models

- `Lead`: sales enquiry, pipeline state and stage history

## Stage 3 follow-ups

- `FollowUp`: lead/customer-linked reminder with UTC instant scheduling, Nairobi-derived views and lifecycle history
- Protected API: `GET/POST /api/follow-ups`, `GET/PUT /api/follow-ups/:id`, `POST /api/follow-ups/:id/reschedule`, `POST /api/follow-ups/:id/complete`, `POST /api/follow-ups/:id/cancel`

## Stage 4 lead conversion

- Protected API: `POST /api/leads/:id/convert`
- Only leads currently in `Won` status can be converted
- Requests may create a customer or link an existing customer reference
- Duplicate email/phone/name checks occur before customer creation
- Conversion uses an atomic Lead-side lock and MongoDB transactions where supported
- Completed conversion metadata makes repeated requests idempotent
- Persisted statuses are `Pending`, `Completed` and `Cancelled`; `Overdue`, `Today` and `Upcoming` are derived views
- Business-facing day boundaries use `Africa/Nairobi` while stored dates remain UTC timestamps

## Deferred architecture

Future Milestones should add lead, conversation, message, channel account, project, quotation, task, notification, integration, and AI models behind provider-independent services.
