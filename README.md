# PixForge AI CRM

PixForge AI CRM is the private internal CRM and business management platform for PixForge Technologies.

## Milestone 1 includes

- React and TypeScript frontend
- Express and TypeScript REST API
- MongoDB Atlas integration through environment variables
- Secure HTTP-only cookie authentication
- One-time administrator provisioning
- Customer CRUD
- Real database dashboard counts
- Editable PixForge business settings
- Responsive desktop and mobile layout

## Stage 2 and Stage 3 backend includes

- Lead CRUD, search, filters, pagination and stage history
- Protected lead and customer follow-up management
- Provider-independent integration status for Gmail, WhatsApp, Messenger and Instagram
- Atomic Won-lead conversion into a new or existing customer with duplicate checks
- UTC follow-up timestamps with Africa/Nairobi-derived overdue, today and upcoming views
- Follow-up completion, rescheduling, cancellation and lifecycle history

## Requirements

- Windows PowerShell
- Node.js 20 or newer
- npm 10 or newer
- MongoDB Atlas cluster or another MongoDB deployment

## Windows PowerShell setup

From the project root:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` in your editor and set:

- `MONGODB_URI` to a MongoDB Atlas connection string
- `JWT_SECRET` to a random secret of at least 32 characters
- `CLIENT_URL` to `http://localhost:5173`
- `COOKIE_SECURE` to `false` for local HTTP development

Generate a JWT secret with PowerShell:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Never paste real credentials into source control or `.env.example`.

## Verify MongoDB Atlas

```powershell
npm run health-check -w server
```

A successful result prints the connected host and database name.

## Provision the initial administrator

Set temporary bootstrap variables in `.env`, but remove them after provisioning:

```dotenv
ADMIN_BOOTSTRAP_NAME=Your Name
ADMIN_BOOTSTRAP_EMAIL=your-administrator@example.com
ADMIN_BOOTSTRAP_PASSWORD=replace-with-a-long-one-time-password
```

Run:

```powershell
npm run bootstrap-admin -w server
```

The bootstrap command refuses to replace an existing administrator. After successful provisioning, remove all `ADMIN_BOOTSTRAP_*` variables from `.env` and restart the server.

## Run locally

```powershell
npm run dev
```

Open `http://localhost:5173`. The API runs at `http://localhost:5000`.

## Quality checks

```powershell
npm test
npm run lint
npm run build
```

## Production build

```powershell
npm run build
```

Deploy the `client/dist` directory to the frontend host and `server/dist` to the Node.js host. Configure production environment variables securely on those hosts.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | Express API port |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Secret used to sign 8-hour authentication cookies |
| `CLIENT_URL` | Allowed frontend origin |
| `COOKIE_SECURE` | Set `true` behind HTTPS in production |
| `ADMIN_BOOTSTRAP_*` | Temporary variables used only for initial administrator provisioning |

## Security notes

- Authentication uses a signed, HTTP-only, SameSite cookie.
- Passwords use bcrypt with a cost factor of 12.
- Login and API requests are rate limited.
- Helmet, restricted CORS, JSON limits, Zod validation, and centralized errors are enabled.
- Do not run the bootstrap command with credentials in a shell command or commit `.env`.

## Milestone boundary

Milestone 1 is complete only after MongoDB and the initial administrator are configured. Leads, projects, quotations, communications, integrations, AI, and reporting are outside this milestone.
