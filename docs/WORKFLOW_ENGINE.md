# Workflow engine

## Parts

A **template** has numbered **versions**. A version holds stages, workstreams and tasks, and tasks can have subtasks down to four levels. Versions are drafts until published, and a published version never changes. A project copies the tasks of the version it starts from.

## Life of a task

```
waiting → ready → assigned → in progress → submitted → checker approved → completed
                                  ↑            │
                                  └─ changes required
skipped and deferred can be reached from most open statuses
```

| Action | By | From | To |
|---|---|---|---|
| Assign, take back | Manager | ready, assigned | assigned, ready |
| Start work | Doer | assigned, changes required | in progress |
| Submit for review | Doer | in progress | submitted |
| Approve, request changes | Checker | submitted | checker approved, changes required |
| Mark done | Manager | checker approved | completed |
| Record as done elsewhere | Manager, with a reason | ready, assigned, in progress | completed |
| Skip, undo | Manager, with a reason | open statuses | skipped, waiting |
| Do later, bring back | Manager, with a reason | waiting, ready, assigned | deferred, then back to assigned if it was assigned and can still start, otherwise waiting |
| Reopen | Manager, with a reason | completed | assigned |

Approval alone does not open the next task: the manager's "Mark done" does.

## Importing the approved plan

On **Workflow templates → Import**, choose a JSON file. The app reports every problem and saves only when there are none. You can enter the expected counts (8 stages, 70 workstreams, 2,433 activities) and it refuses a file that does not match.

```json
{
  "stages": [{
    "title": "Day 1 – Meeting 1", "dayStart": 1, "dayEnd": 1, "projectStatus": "onboarding",
    "workstreams": [{
      "title": "Kick-off", "service": "SEO",
      "tasks": [{
        "key": "K1", "title": "Example task", "executionRole": "CO", "checkerRole": "SU",
        "estimatedMinutes": 60, "priority": "medium", "startDay": 1, "dueDay": 1,
        "requiredReport": "What to write", "evidenceRequired": true, "acceptanceCriteria": ["What must be true"],
        "dependsOn": [], "subtasks": [{ "title": "Example step" }]
      }]
    }]
  }]
}
```

Only titles and the stage → workstream → task structure are required to read the file; publishing also needs a doer role and a checker role on each task. `dependsOn` uses the `key` of another task. Roles are the role keys on the Designations page. `service` limits a workstream to projects with that service.

The real `pm.json` has not been seen. If its layout differs, it needs a small conversion, not a change to the engine.

## Choosing people

For each role: the position in the project's pod, then shared positions. A vacant position passes to its backup. For a checker, other pods are tried last, and the doer is never chosen. Anyone can be replaced by hand in the project wizard, and problems must be solved there before the project can be made.
