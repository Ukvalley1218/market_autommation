# Progress

State on 18 December 2026.

## Checked

| What | Result |
|---|---|
| Server tests | 93 of 93 pass |
| Interface tests | 16 of 16 pass |
| Browser tests | Project from client to finished task, workflow drafting and publishing, leave, rules, recurring tasks, roles, exports, guide, invitations: pass |
| Every page on a computer and a 360 px phone, and every menu of five roles | No errors, refused requests or sideways scrolling |
| Automatic accessibility checks on 36 pages, light and dark | Pass, except three faults inside the FullCalendar library |
| Speed at 72,990 activities | Measured, see TESTING_GUIDE |
| Server in production mode | Starts, sets a secure cookie, hides the API browser |

## Not checked

- The containers, server scripts, Nginx files and GitHub workflows. This computer has no Docker. Only their syntax was checked.
- Redis and BullMQ, S3 storage, real SMTP and WhatsApp. No accounts were available. The same features were tested with the local replacements.
- Screen readers, and browsers other than Chrome.

## Not built

| Item | Instead |
|---|---|
| Two-step sign-in | – |
| Custom fields and company branding | Name and time zone can be set |
| Backup settings inside the app | Scripts on the server |
| Virus scanning of uploads | Type, size and content checks |
| Bulk changes to employees | Import and export |
| Client portal and Client role | Approvals are recorded by staff |
| Google or Outlook calendar sync | – |
| Ready-made CRM connection | Signed webhooks |
| Changes shown before the server confirms | The button shows it is busy, then the result |
| Redis caching, scrolling only visible rows | Pages of results. The measured speed did not need more |
