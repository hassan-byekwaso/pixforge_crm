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

## Deferred architecture

Future Milestones should add lead, conversation, message, channel account, project, quotation, task, notification, integration, and AI models behind provider-independent services.
