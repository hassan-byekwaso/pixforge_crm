# Production Readiness

## Existing safeguards
- JWT HTTP-only cookie authentication and protected routes
- Zod request validation and centralized API errors
- Helmet security headers, restricted CORS, JSON size limits and rate limiting
- Mongoose validation, indexes and sparse unique constraints
- UTC instant storage with Africa/Nairobi business-facing date calculations
- AI and outbound messaging default to draft-only until explicit approval
- Integration providers remain disabled until official credentials and app review are supplied

## Known follow-up
- Run MongoDB integration tests only against strict `pixforge_accept_<22hex>` databases.
- Configure real provider webhooks and OAuth credentials outside source control.
- Set `COOKIE_SECURE=true` behind HTTPS and verify Vite proxy/CORS in production.
- Add CSRF protection if authentication cookies are ever accepted from cross-site browser contexts.
- Review duplicate Customer indexes before adding uniqueness migrations.
- Add a persistent queue/scheduler for notification and integration retries.
- Add server-side PDF generation if browser printing is not acceptable.

## Backup and recovery
- Enable Atlas continuous backups or scheduled snapshots.
- Test restores into an isolated database with application migrations before production cutover.
- Never run integration cleanup against `pixforge_crm`.
