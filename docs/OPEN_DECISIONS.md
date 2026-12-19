# Open decisions

What was assumed because nobody has decided it yet. Each can be changed without rebuilding.

## Needs an answer before real use

| No. | Question | Used for now |
|---|---|---|
| D-01 | The requirements document (FRD) was never supplied | The master prompt alone |
| D-02 | The approved 2,433 activities (`pm.json`) were never supplied | An invented sample of 45 tasks, marked as demonstration |
| D-03 | Is the layout of `pm.json` the one in WORKFLOW_ENGINE? | Our own layout |
| D-04 | Who checks whom, and the exact permissions of each role | Proposals, in ROLE_PERMISSION_MATRIX |
| D-08 | Who reports to whom, and who is in which pod | A first proposal, shown in the organization tree |
| D-09 | Server, domain, email account, file storage, WhatsApp account | None |

## Can be settled while in use

| No. | Question | Used for now | Change it in |
|---|---|---|---|
| D-05 | Must the manager sign off each stage? | No | System settings |
| D-06 | When is a project at risk or off track? | 8% overdue or 15 points behind; 20% overdue or past its date | `dashboard/metrics.js` |
| D-07 | Working week | Monday to Saturday, eight hours | System settings |
| D-10 | Time zone | Asia/Kolkata | System settings |
| D-11 | When are people alerted? | Overdue 1 day, review waiting 24 hours, blocked 2 days, load over 120% | System settings |
| D-12 | Office and ZIP files | Not allowed, because they can carry harmful content | System settings |
| D-13 | Upload limits | 32 MB a file, 60 files a task | System settings |
| D-14 | How long must audit records, messages and files of former clients be kept? | Kept without limit | Needs building |

## Decided

| Question | Decision |
|---|---|
| TypeScript or JavaScript | JavaScript, by the owner |
| Order of delivery | All phases, by the owner |
| One company or many | One. Use by several companies is not claimed |
