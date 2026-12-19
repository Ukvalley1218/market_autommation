# Architecture

```
Browser (React)  ── HTTPS ──  Nginx  ──  API (Express)  ──  MongoDB (replica set)
       └──── live updates (Socket.IO) ────┘      │   └────  Files: folder or S3 bucket
                                           Worker ──── Redis (queue)
```

| Folder | Holds |
|---|---|
| `backend/src/modules/<area>` | Models, rules and routes of one area |
| `backend/src/services` | Access, events, live updates, storage, mail, encryption |
| `backend/src/jobs` | Scheduled work |
| `frontend/src/features/<area>` | Pages of one area |
| `frontend/src/components` | Shared parts. `guide/` is the on-screen guide |
| `e2e` | Browser tests |
| `deploy` | Containers and server scripts |

## How a request is handled

1. `authenticate` checks the short-lived access token **and** that its session is still open, so signing out or deactivating someone works at once.
2. `requirePermission` finds the widest scope the person holds for that permission: own, assigned, projects, pod, department or organization.
3. `accessFor` turns the scope into a database filter. Lists, single records, files, reports, search and live updates all use it. Records out of reach answer 404.
4. Zod checks the input. Unknown fields and query operators are refused.
5. Important changes write an audit record that the model refuses to change or delete.

The interface hides what someone may not do, but only for convenience. The server decides.

## Tasks

Every step of a workflow is one record. A *card* is a task with a doer and a checker; *leaf* records carry progress. Moving a card uses a conditional update, so of two simultaneous clicks only one succeeds. The rules themselves are pure functions in `tasks/engine.js`.

## Live updates

A change is announced to the people who may see the project. Their browser then asks the API again, so the announcement carries no private content. Several API processes would need a Socket.IO adapter, which is not set up: run one API container.

## Scheduled work

| Job | Every |
|---|---|
| Send queued email, WhatsApp and webhook messages | 30 seconds |
| Deadlines, blocked work, late reviews, overload | 5 minutes |
| Meeting reminders | 5 minutes |
| Create recurring tasks, sync leave, daily summaries | 10 minutes |
| Remove unfinished uploads | 6 hours |

With `REDIS_URL` they run through BullMQ; without it, on timers inside the API. A database lease stops two copies running together, and unique keys stop duplicates.

## Security

- Argon2id passwords. Refresh tokens are stored as hashes, change on every use, and replaying an old one ends the session.
- The refresh cookie is HttpOnly, Secure in production and SameSite=Strict, and its routes also need a header other sites cannot send.
- Sign-in and other sensitive routes are rate limited.
- Files are private. Links are signed and short-lived, and the content must match its type.
- Integration secrets are encrypted and never returned. Webhooks are signed and cannot call private network addresses.
- Logs hold addresses and status codes, not bodies, cookies or tokens.

The database carries an `organization` on every record, but this is a **single-company** system. It has not been tested as software shared between companies and must not be sold as such.
