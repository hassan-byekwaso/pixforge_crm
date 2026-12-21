# Deployment Preparation

## Frontend
- Run `npm run build --workspace client`
- Deploy `client/dist` to the approved static host
- Set the browser origin in backend `CLIENT_URL`
- Preserve HTTPS and HTTP-only cookie behavior

## Backend
- Run `npm run build --workspace server`
- Deploy `server/dist` with Node.js 20+
- Configure `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `COOKIE_SECURE=true`, and `NODE_ENV=production`
- Never set secrets in `VITE_*` variables or source control
- Use the existing bootstrap script only after removing bootstrap credentials from production environment files

## MongoDB Atlas
- Restrict network access and database users
- Use a least-privilege application user
- Separate production and acceptance database names
- Enable backups and test restore procedures

## External integrations
- Gmail requires official OAuth and least-privilege scopes
- WhatsApp requires Meta Cloud API approval, webhooks and an approved phone number
- Messenger/Instagram require Meta app review and eligible accounts
- TikTok and X messaging are not claimed as operational
- AI defaults to draft-only; live sending requires explicit approval or narrowly configured automation

## Not included in this checkpoint
- Public deployment
- DNS changes
- Production credential changes
- Live webhook registration
- Paid service activation
