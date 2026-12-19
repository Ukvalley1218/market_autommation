# Growth Valley

Project and operations management for a marketing agency: clients, projects made from workflow templates, tasks with a doer and a different checker, people and pods, reports, automation and an on-screen guide.

## Start it on your computer

Needs Node.js 22 or newer. MongoDB is downloaded by itself the first time.

```
npm install
copy backend\.env.example backend\.env     (cp on Mac and Linux)
npm run db                                 keep this window open
npm run seed:demo                          in a second window: people, projects and tasks to try
npm run dev -w backend                     then this
npm run dev -w frontend                    and this, in a third window
```

Open http://localhost:5173. `npm run seed:demo` prints the accounts and, unless you set them in `backend/.env`, their passwords. `npm run dev` starts the database, API and web app together once the data has been loaded.

`npm run seed` loads only the organisation and an administrator. Demonstration records are fictional and are marked as such in the app.

## Everyday commands

| Command | What it does |
|---|---|
| `npm test` | Server and interface tests |
| `npm run e2e` | Browser tests, on their own database (needs `npm run db`) |
| `npm run lint` | Code checks |
| `npm run build` | Production build of the web app |
| `npm run docs` | Rewrites the API, database and permission documents from the code |
| `npm run load-test -w backend` | Speed at 30 projects and 72,990 activities |

## Documents

Start with [USER_GUIDE](docs/USER_GUIDE.md) to use it, [ARCHITECTURE](docs/ARCHITECTURE.md) to change it, [DEPLOYMENT_GUIDE](docs/DEPLOYMENT_GUIDE.md) to put it on a server, and [OPEN_DECISIONS](docs/OPEN_DECISIONS.md) for what the business still has to confirm.
