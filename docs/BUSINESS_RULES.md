# Business rules

The server enforces all of these. "Test" names the file in `backend/tests` that covers the rule; "–" means it is built but has no test of its own.

| Rule | How it works here | Test |
|---|---|---|
| BR-001, 002 Every project has a project manager who owns it | Required when a project is made. Only that manager, or someone with wider access, can manage it | work |
| BR-003 Every project belongs to a pod | Required when a project is made | work |
| BR-004, 005 One doer and one checker | One field each. A project cannot be made while a task lacks either | work |
| BR-006 Doer and checker differ | Checked by the model, the allocation and reassignment | dashboard, rules, work |
| BR-007, 008 Project managers and the Operations Director never hold execution tasks | Their positions cannot be chosen as doer, and permission to do tasks is removed | unit, dashboard |
| BR-009, 010 Prerequisites first, independent work together | `evaluate()` | rules, work |
| BR-011 Skipped counts as cleared | Same | rules, work |
| BR-012, 013 Deferred work is not ready and unlocks nothing | Same | rules, work |
| BR-014 A stage waits for the one before | Same. Sign-off by the manager can be required in Settings | rules, work |
| BR-015 Vacant positions use the backup | Allocation follows the backup position, up to five steps | rules |
| BR-016 Progress counts leaf activities | See formulas | work |
| BR-017 Subtasks before submission | Every subtask is ticked, or skipped with a reason | work |
| BR-018 Projects progress independently | Every calculation is limited to one project | work |
| BR-019 Published versions never change | The model refuses. Changes need a new draft; running projects keep their version | work |
| BR-020, 034 History is kept | Task events and submissions are only added to | work |
| BR-021 Important changes are audited | Audit records cannot be changed or deleted | auth |
| BR-022 Review before completion | Only an approved task can be marked done. The exception, "Record as done elsewhere", needs a reason and is recorded | work |
| BR-023, 024 No access to others' tasks and files | Filters from the permission scope | work |
| BR-025 Completed and skipped stay apart | Counted and shown separately | unit |
| BR-026 Overdue is separate from status | Worked out from the due date | dashboard |
| BR-027 Reopening shows what follows | Lists the affected tasks. Work already started is left alone | rules, work |
| BR-028 No duplicate recurring tasks | A unique key for each rule and date | work |
| BR-029 Automation cannot bypass rules | Rules use the same actions as people | work |
| BR-030 Formulas are documented | Below | unit |
| BR-031 Original activities come only from approved data | Nothing is invented. Samples are marked | – |
| BR-032 Simulation changes nothing | Pure calculation | work |
| BR-033 Actions are checked on the server | Each action lists where it may start, the permission and who may do it | work |
| BR-035 Deactivation finds open work | Someone must take it over first | work |

## Formulas

- **Completion** = completed leaves ÷ all leaves. Recurring tasks do not count.
- **Cleared** = (completed + skipped) ÷ all leaves. This is what opens stages.
- **Planned progress** = the part of the time between start and expected completion that has passed.
- **Overdue** = open tasks due before today, in the organisation's time zone.
- **Health**: *off track* when the completion date has passed with open tasks, or 20% or more of open tasks are overdue. *At risk* when 8% or more are overdue, or completion is more than 15 points behind planned progress. Otherwise *on track*. On-hold projects show *paused*.
- **Utilization** = estimated minutes of open work in the next five working days ÷ capacity on those days, without days off.

The health limits are proposals (D-06).
