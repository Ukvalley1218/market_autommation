# Testing

| Command | Covers | Needs |
|---|---|---|
| `npm test` | Rules, API, permissions, interface parts | Nothing. The server tests start their own database |
| `npm run e2e` | Real use in Chrome | `npm run db` |
| `npm run load-test -w backend` | Speed at full size | `npm run db`, about five minutes |

Browser tests use the database `growth_valley_e2e` on ports 4100 and 5273, and the load test uses `growth_valley_load`. Both refuse any database without that ending, so neither touches the data you work with. `growth_valley_e2e` is emptied at the start of every run.

| Browser test | Covers |
|---|---|
| `flows` | Client → handover → project → assign → submit → changes → approve → done; workflow drafting; leave, rules, recurring tasks, roles, exports |
| `pages` | Every page on two screen sizes, and the menus of five roles |
| `guide` | Every step of the guide: inside the window, something highlighted, text present |
| `accessibility` | Automatic WCAG 2.1 A and AA checks, light and dark |
| `foundation` | Sign-in, invitations, sessions, keyboard, layouts |

Run one with `npx playwright test e2e/guide.spec.js`. `SHOTS=<folder>` makes `pages` and `guide` save pictures.

## Measured speed

18 December 2026, on the development laptop, which also ran the database. 30 projects of 2,433 numbered filler activities: 72,990 activities, 88,296 task records. Times are for the server's answer, in milliseconds.

| Request | Typical | Slowest of 20 | Ten at once |
|---|---|---|---|
| Opening a project board | 62 | 87 | 408 |
| Board, stage of 1,360 activities | 131 | 160 | 1,024 |
| Roadmap | 75 | 85 | 690 |
| Task list, first page | 151 | 214 | 565 |
| Task search | 196 | 409 | 1,103 |
| One task | 59 | 77 | 414 |
| Project list | 274 | 329 | 948 |
| Workload | 188 | 400 | 712 |
| Pod report | 659 | 835 | 2,135 |
| Dashboard, project manager | 511 | 648 | 4,203 |
| Dashboard, whole organisation | 901 | 1,003 | 5,516 |

Creating one project of 2,433 activities takes about 5 seconds. The dashboard is the first thing to improve if many people open it together. These figures leave out drawing the page and the internet connection, so measure again on the real server.
