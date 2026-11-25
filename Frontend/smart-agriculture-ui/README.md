# SmartFarm frontend

React, TypeScript, Vite, Tailwind CSS, Axios, React Router, Recharts, and SignalR client for the ASP.NET Core Smart Agriculture API.

## Run locally

1. Install Node.js 20 or newer.
2. Start the backend using its HTTP profile (`http://localhost:5269`).
3. Copy `.env.example` to `.env` if the API or SignalR hub uses a different address.
4. Run `npm install`, then `npm run dev`.
5. Open `http://localhost:5173` and sign in with an existing backend account.

This workspace also has a portable Node.js runtime under `../../.tools/node-v26.13.1-win-x64` (the runtime folder is ignored by Git). In PowerShell, from this frontend directory, add it to the current terminal session before running npm:

```powershell
$nodeDir = (Resolve-Path ..\..\.tools\node-v26.13.1-win-x64).Path
$env:Path = "$nodeDir;$env:Path"
npm install
npm run dev
```

The backend CORS policy allows `http://localhost:5173` by default. For deployment, set the backend configuration key `Frontend:AllowedOrigins` to an explicit list of frontend origins. Keep each origin exact; the API uses bearer tokens and does not allow wildcard origins.

## Session and permissions

The access token stays in memory. The rotating refresh token is kept in `sessionStorage` so the session can recover after a page reload and ends when the tab session ends. Every API request retries once after a shared refresh operation. A failed refresh returns the user to login. This follows the current backend response contract; using an HttpOnly refresh cookie would require a coordinated backend auth change.

Routes and actions use permission claims for navigation and affordances. The API remains responsible for enforcing access. A 403 is shown as an application error.

## Connected views

- Dashboard, farms, fields, crops, plantings, harvests, care schedules, pest incidents, alerts, users, audit log, and file upload/download use the backend API.
- Sensor monitoring reads hourly or daily history and joins only farms returned for the signed-in user through the `FarmHub` SignalR method. Sensor keys are shown only in the one-time provisioning/rotation dialog.
- The backend has upload/download endpoints but no list-files endpoint, so the Files view lists files uploaded in the current browser session only.
- The API currently supports temperature, air humidity, soil moisture, and pH. It does not expose an ambient-light measurement.

No API keys, JWT secrets, or database credentials belong in frontend environment variables. `VITE_API_URL` and `VITE_HUB_URL` are public service addresses only.

To enable the plant assistant, configure the backend API key locally and restart the backend. From the repository root, run `dotnet user-secrets set "OpenAI:ApiKey" "<your OpenAI API key>" --project WebApplication1.csproj`. The backend also accepts the `OPENAI_API_KEY` environment variable. Never put this key in a `VITE_*` variable or commit it to appsettings files.
