# Database

Made by `npm run docs` from the Mongoose models. Do not edit by hand.

MongoDB, running as a replica set because some changes use transactions. Every business record belongs to one `organization`. Dates are stored in UTC and shown in the organisation’s time zone.

## Attachment

Collection `attachments`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `folder` | string |  |
| `category` | string | one of: general, brief, evidence, creative, report, contract, meeting |
| `mime` | string | required |
| `size` | number | required |
| `storageKey` | string | required |
| `project` | id of Project |  |
| `task` | id of Task |  |
| `client` | id of Client |  |
| `uploadedBy` | id of User | required |
| `status` | string | one of: pending, stored, deleted |
| `family` | id | required |
| `number` | number |  |
| `isLatest` | boolean |  |
| `downloads` | number |  |

Indexes:

- `{"storageKey":1}`, unique
- `{"organization":1,"status":1,"isLatest":1,"createdAt":-1}`
- `{"task":1,"status":1}`
- `{"project":1,"status":1}`
- `{"family":1,"number":-1}`

## AuditLog

Collection `auditLogs`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization |  |
| `actor` | id of User |  |
| `action` | string | required |
| `module` | string | required |
| `recordId` | id |  |
| `before` | mixed |  |
| `after` | mixed |  |
| `reason` | string |  |
| `requestId` | string |  |

Indexes:

- `{"organization":1,"createdAt":-1}`
- `{"module":1,"recordId":1,"createdAt":-1}`

## AutomationRule

Collection `automationRules`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `description` | string |  |
| `isActive` | boolean |  |
| `trigger` | string | required; one of: project.created, client.handed_over, dependency.completed, stage.completed, task.assign, task.start, task.submit, task.approve, task.complete, task.skip, task.overdue, review.overdue, employee.unavailable, recurring.created |
| `conditions` | list of records |  |
| `actions` | list of mixed |  |

Indexes:

- `{"organization":1,"trigger":1,"isActive":1}`

## AutomationRun

Collection `automationExecutions`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id | required |
| `rule` | id of AutomationRule | required |
| `event` | string | required |
| `trigger` | string |  |
| `task` | id of Task |  |
| `project` | id of Project |  |
| `status` | string | one of: running, succeeded, failed |
| `results` | list of mixed |  |
| `attempts` | number |  |

Indexes:

- `{"rule":1,"event":1}`, unique
- `{"organization":1,"createdAt":-1}`

## Client

Collection `clients`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `code` | string | required |
| `companyName` | string | required |
| `industry` | string |  |
| `contactPerson` | string |  |
| `email` | string |  |
| `phone` | string |  |
| `website` | string |  |
| `address` | string |  |
| `notes` | string |  |
| `services` | list of string |  |
| `onboardingDate` | string |  |
| `weeklyReport` | boolean |  |
| `projectManager` | id of Employee |  |
| `pod` | id of Pod |  |
| `status` | string | one of: onboarding, active, on_hold, archived |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"code":1}`, unique
- `{"organization":1,"companyName":1}`

## ClientApproval

Collection `clientApprovals`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `title` | string | required |
| `kind` | string | one of: strategy, brand, creative, content_plan, website, campaign, go_live, other |
| `project` | id of Project | required |
| `task` | id of Task |  |
| `description` | string |  |
| `requestedBy` | id of User |  |
| `requestedAt` | date |  |
| `dueDate` | string |  |
| `approver` | string |  |
| `status` | string | one of: draft, pending, approved, changes_requested, rejected, cancelled |
| `history` | list of records |  |

Indexes:

- `{"organization":1,"status":1,"dueDate":1}`
- `{"project":1}`

## Comment

Collection `taskComments`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id | required |
| `task` | id of Task | required |
| `author` | id of User | required |
| `text` | string | required |
| `mentions` | list of id of User |  |

Indexes:

- `{"task":1,"createdAt":1}`

## CommunicationLog

Collection `communicationLogs`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `channel` | string | required; one of: email, whatsapp, webhook |
| `to` | string | required |
| `subject` | string |  |
| `text` | string |  |
| `payload` | mixed |  |
| `webhook` | id of Webhook |  |
| `project` | id of Project |  |
| `client` | id of Client |  |
| `status` | string | one of: queued, sending, sent, failed |
| `attempts` | number |  |
| `nextAttemptAt` | date |  |
| `error` | string |  |
| `sentAt` | date |  |
| `dedupeKey` | string | required |

Indexes:

- `{"organization":1,"dedupeKey":1}`, unique
- `{"status":1,"nextAttemptAt":1}`
- `{"organization":1,"createdAt":-1}`

## Delegation

Collection `delegations`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `from` | id of Employee | required |
| `to` | id of Employee | required |
| `startDate` | string | required |
| `endDate` | string | required |
| `reason` | string | required |
| `status` | string | one of: pending, approved, rejected |
| `decidedBy` | id of User |  |
| `decidedAt` | date |  |
| `movedTasks` | number |  |

Indexes:

- `{"organization":1,"status":1,"createdAt":-1}`

## Department

Collection `departments`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `isActive` | boolean |  |

Indexes:

- `{"organization":1,"name":1}`, unique

## Designation

Collection `designations`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `key` | string | required |
| `name` | string | required |
| `department` | id of Department |  |
| `canExecute` | boolean |  |
| `canCheck` | boolean |  |
| `requiredSkills` | list of string |  |
| `dailyCapacityMinutes` | number |  |
| `isActive` | boolean |  |

Indexes:

- `{"organization":1,"key":1}`, unique

## Employee

Collection `employees`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `code` | string | required |
| `name` | string | required |
| `email` | string |  |
| `phone` | string |  |
| `joiningDate` | string |  |
| `skills` | list of string |  |
| `notes` | string |  |
| `designation` | string |  |
| `department` | id of Department |  |
| `pod` | id of Pod |  |
| `employmentStatus` | string | one of: active, inactive |
| `availability` | string | one of: available, on_leave, unavailable |
| `dailyCapacityMinutes` | number |  |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"code":1}`, unique
- `{"organization":1,"pod":1,"employmentStatus":1}`

## Handover

Collection `clientHandovers`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `client` | id of Client | required |
| `operationsDirector` | id of User | required |
| `projectManager` | id of Employee | required |
| `pod` | id of Pod | required |
| `services` | list of string |  |
| `notes` | string |  |
| `requiredDocuments` | list of records |  |
| `pendingActivities` | list of string |  |
| `handedOverAt` | date | required |
| `status` | string | one of: handed_over, acknowledged |
| `acknowledgedAt` | date |  |
| `acknowledgedBy` | id of User |  |

Indexes:

- `{"client":1,"createdAt":-1}`

## Holiday

Collection `holidays`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `date` | string | required |

Indexes:

- `{"organization":1,"date":1}`, unique

## Integration

Collection `integrations`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `key` | string | required |
| `isActive` | boolean |  |
| `config` | mixed |  |
| `secret` | string |  |

Indexes:

- `{"organization":1,"key":1}`, unique

## JobLease

Collection `jobLeases`.

| Field | Type | Notes |
|---|---|---|
| `until` | date |  |
| `lastRunAt` | date |  |
| `lastError` | string |  |
| `ms` | number |  |

## Leave

Collection `employeeAvailability`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `employee` | id of Employee | required |
| `type` | string | one of: leave, unavailable |
| `from` | string | required |
| `to` | string | required |
| `reason` | string |  |
| `status` | string | one of: pending, approved, rejected, cancelled |
| `decidedBy` | id of User |  |
| `decidedAt` | date |  |

Indexes:

- `{"organization":1,"status":1,"from":1}`
- `{"employee":1,"from":1}`

## LibraryTask

Collection `taskTemplates`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `title` | string | required |
| `description` | string |  |
| `executionRole` | string |  |
| `checkerRole` | string |  |
| `estimatedMinutes` | number |  |
| `priority` | string | one of: low, medium, high, urgent |
| `requiredReport` | string |  |
| `evidenceRequired` | boolean |  |
| `acceptanceCriteria` | list of string |  |
| `optional` | boolean |  |
| `category` | string |  |
| `tags` | list of string |  |
| `subtasks` | list of string |  |
| `isArchived` | boolean |  |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"isArchived":1,"title":1}`

## LinkToken

Collection `passwordResetTokens`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `user` | id of User | required |
| `purpose` | string | required; one of: activate, reset |
| `tokenHash` | string | required |
| `usedAt` | date |  |
| `expiresAt` | date | required |

Indexes:

- `{"user":1}`
- `{"tokenHash":1}`, unique
- `{"expiresAt":1}`, removes old records

## LoginHistory

Collection `loginHistory`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `user` | id of User |  |
| `outcome` | string | required; one of: success, wrong_password, deactivated |
| `ip` | string |  |
| `userAgent` | string |  |

Indexes:

- `{"user":1}`
- `{"createdAt":1}`, removes old records

## Meeting

Collection `meetings`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `title` | string | required |
| `project` | id of Project |  |
| `type` | string | one of: internal, client, project, strategy, review, operations |
| `client` | id of Client |  |
| `startsAt` | date | required |
| `durationMinutes` | number |  |
| `organizer` | id of Employee |  |
| `participants` | list of id of Employee |  |
| `agenda` | string |  |
| `link` | string |  |
| `minutes` | string |  |
| `decisions` | string |  |
| `followUpDate` | string |  |
| `actionItems` | list of records |  |
| `status` | string | one of: scheduled, held, cancelled |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"startsAt":1}`

## Notification

Collection `notifications`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `user` | id of User | required |
| `category` | string | required; one of: assignments, reviews, deadlines, projects, meetings, approvals, comments, escalations, digest |
| `title` | string | required |
| `body` | string |  |
| `link` | string |  |
| `readAt` | date |  |
| `dedupeKey` | string | required |

Indexes:

- `{"user":1,"dedupeKey":1}`, unique
- `{"user":1,"readAt":1,"createdAt":-1}`
- `{"createdAt":1}`, removes old records

## NotificationPreference

Collection `notificationpreferences`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `user` | id of User | required |
| `off` | list of string |  |
| `email` | list of string |  |

Indexes:

- `{"user":1}`, unique

## NotificationTemplate

Collection `notificationtemplates`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `key` | string | required |
| `name` | string |  |
| `subject` | string | required |
| `body` | string | required |
| `variables` | list of string |  |

Indexes:

- `{"organization":1,"key":1}`, unique

## Organization

Collection `organizations`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `name` | string | required |
| `slug` | string | required |
| `timeZone` | string | required |
| `workingDays` | list of number |  |
| `dailyCapacityMinutes` | number |  |
| `requireStageSignOff` | boolean |  |
| `uploads.maxFilesPerTask` | number |  |
| `uploads.maxFileMiB` | number |  |
| `uploads.maxSvgMiB` | number |  |
| `uploads.allowOffice` | boolean |  |
| `escalation.isActive` | boolean |  |
| `escalation.overdueDays` | number |  |
| `escalation.reviewHours` | number |  |
| `escalation.blockedDays` | number |  |
| `escalation.capacityPercent` | number |  |
| `escalation.recipients` | list of string |  |
| `features.whatsapp` | boolean |  |
| `features.webhooks` | boolean |  |
| `features.automation` | boolean |  |

Indexes:

- `{"slug":1}`, unique

## Pod

Collection `pods`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `description` | string |  |
| `isActive` | boolean |  |

Indexes:

- `{"organization":1,"name":1}`, unique

## Position

Collection `positions`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `code` | string | required |
| `title` | string | required |
| `designation` | id of Designation |  |
| `reportsTo` | id of Position |  |
| `canCheck` | boolean |  |
| `department` | id of Department | required |
| `pod` | id of Pod |  |
| `holder` | id of Employee |  |
| `isOccupied` | boolean |  |
| `backupPosition` | id of Position |  |

Indexes:

- `{"organization":1,"code":1}`, unique

## Project

Collection `projects`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `code` | string | required |
| `name` | string | required |
| `client` | id of Client | required |
| `projectManager` | id of Employee | required |
| `pod` | id of Pod | required |
| `status` | string | one of: draft, onboarding, active, on_hold, under_review, go_live, ongoing, completed, cancelled, archived |
| `priority` | string | one of: low, medium, high, urgent |
| `startDate` | date |  |
| `expectedCompletionDate` | date |  |
| `description` | string |  |
| `services` | list of string |  |
| `expectedGoLiveDate` | date |  |
| `completedAt` | date |  |
| `template` | id of WorkflowTemplate |  |
| `workflowVersion` | id of WorkflowVersion |  |
| `workflowNumber` | number |  |
| `currentStage.order` | number |  |
| `currentStage.name` | string |  |
| `stages` | list of records |  |
| `workstreams` | list of records |  |
| `allocations` | list of records |  |
| `revision` | number |  |
| `idempotencyKey` | string |  |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"code":1}`, unique
- `{"organization":1,"status":1,"expectedCompletionDate":1}`
- `{"organization":1,"idempotencyKey":1}`, unique, for some records only
- `{"projectManager":1,"status":1}`
- `{"pod":1,"status":1}`

## RecurringRule

Collection `recurringTaskRules`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `project` | id of Project | required |
| `title` | string | required |
| `description` | string |  |
| `assignee` | id of Employee | required |
| `checker` | id of Employee | required |
| `priority` | string |  |
| `estimatedMinutes` | number |  |
| `requiredReport` | string |  |
| `acceptanceCriteria` | list of string |  |
| `subtasks` | list of string |  |
| `frequency` | string | required; one of: daily, weekly, monthly, quarterly, yearly |
| `every` | number |  |
| `weekdays` | list of number |  |
| `startDate` | string | required |
| `endDate` | string |  |
| `workingDaysOnly` | boolean |  |
| `dueInDays` | number |  |
| `status` | string | one of: active, paused, cancelled |
| `generatedThrough` | string |  |
| `isDemo` | boolean |  |

Indexes:

- `{"status":1}`
- `{"organization":1,"project":1}`

## RefreshToken

Collection `refreshTokens`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `session` | id of Session | required |
| `tokenHash` | string | required |
| `usedAt` | date |  |
| `expiresAt` | date | required |

Indexes:

- `{"session":1}`
- `{"tokenHash":1}`, unique
- `{"expiresAt":1}`, removes old records

## Role

Collection `roles`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `key` | string | required |
| `name` | string | required |
| `description` | string |  |
| `isSystem` | boolean |  |
| `isActive` | boolean |  |
| `grantsAll` | boolean |  |
| `grants` | list of records |  |

Indexes:

- `{"organization":1,"key":1}`, unique

## ScanMark

Collection `scanMarks`.

| Field | Type | Notes |
|---|---|---|
| `key` | string | required |

Indexes:

- `{"key":1}`, unique
- `{"createdAt":1}`, removes old records

## Session

Collection `sessions`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `user` | id of User | required |
| `userAgent` | string |  |
| `ip` | string |  |
| `lastSeenAt` | date |  |
| `expiresAt` | date | required |
| `revokedAt` | date |  |
| `revokedReason` | string |  |

Indexes:

- `{"user":1}`
- `{"expiresAt":1}`, removes old records

## Submission

Collection `taskSubmissions`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id | required |
| `task` | id of Task | required |
| `number` | number | required |
| `report` | string |  |
| `actualMinutes` | number |  |
| `submittedBy` | id of Employee |  |
| `checker` | id of Employee |  |
| `submittedAt` | date |  |
| `decision` | string | one of: approved, changes_requested |
| `comment` | string |  |
| `decidedBy` | id of Employee |  |
| `decidedAt` | date |  |

Indexes:

- `{"task":1,"number":1}`, unique
- `{"organization":1,"decidedBy":1,"decidedAt":-1}`

## Task

Collection `projectTasks`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `code` | string | required |
| `title` | string | required |
| `description` | string |  |
| `project` | id of Project | required |
| `kind` | string | one of: workflow, adhoc, recurring |
| `templateKey` | string |  |
| `stage.order` | number |  |
| `stage.name` | string |  |
| `workstreamKey` | string |  |
| `workstream` | string |  |
| `isCard` | boolean |  |
| `isLeaf` | boolean |  |
| `card` | id of Task |  |
| `parent` | id of Task |  |
| `order` | number |  |
| `executionRole` | string |  |
| `checkerRole` | string |  |
| `assignee` | id of Employee |  |
| `checker` | id of Employee |  |
| `assignedBy` | id of User |  |
| `priority` | string | one of: low, medium, high, urgent |
| `status` | string | one of: waiting, ready, assigned, in_progress, submitted, changes_required, checker_approved, completed, deferred, skipped |
| `ticked` | boolean |  |
| `skippedAlone` | boolean |  |
| `estimatedMinutes` | number |  |
| `actualMinutes` | number |  |
| `plannedStartDate` | date |  |
| `dueDate` | date |  |
| `startedAt` | date |  |
| `submittedAt` | date |  |
| `completedAt` | date |  |
| `dependsOn` | list of id of Task |  |
| `requiredReport` | string |  |
| `evidenceRequired` | boolean |  |
| `acceptanceCriteria` | list of string |  |
| `optional` | boolean |  |
| `labels` | list of string |  |
| `watchers` | list of id of User |  |
| `reason` | string |  |
| `recurrence.rule` | id of RecurringRule |  |
| `recurrence.date` | string |  |
| `isDemo` | boolean |  |

Indexes:

- `{"project":1,"isCard":1,"stage.order":1,"order":1}`
- `{"project":1,"isLeaf":1,"status":1}`
- `{"card":1,"order":1}`
- `{"dependsOn":1}`
- `{"organization":1,"isCard":1,"status":1,"dueDate":1}`
- `{"organization":1,"isCard":1,"completedAt":-1}`
- `{"assignee":1,"isCard":1,"status":1,"dueDate":1}`
- `{"checker":1,"isCard":1,"status":1,"submittedAt":1}`
- `{"recurrence.rule":1,"recurrence.date":1}`, unique, for some records only
- `{"title":"text","code":"text"}`

## TaskEvent

Collection `taskHistory`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id | required |
| `project` | id of Project |  |
| `task` | id of Task |  |
| `actor` | id of User |  |
| `type` | string | required |
| `from` | string |  |
| `to` | string |  |
| `reason` | string |  |
| `details` | mixed |  |
| `at` | date |  |

Indexes:

- `{"task":1,"at":-1}`
- `{"project":1,"at":-1}`
- `{"organization":1,"at":-1}`

## User

Collection `users`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `email` | string | required |
| `passwordHash` | string |  |
| `status` | string | one of: invited, active, deactivated |
| `roles` | list of id of Role |  |
| `employee` | id of Employee |  |
| `lastLoginAt` | date |  |
| `isDemo` | boolean |  |

Indexes:

- `{"email":1}`, unique
- `{"organization":1,"status":1,"name":1}`

## Webhook

Collection `webhookConfigurations`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `url` | string | required |
| `secret` | string | required |
| `isActive` | boolean |  |

## WorkflowTemplate

Collection `workflowtemplates`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `name` | string | required |
| `description` | string |  |
| `status` | string | one of: active, archived |
| `isDemo` | boolean |  |

Indexes:

- `{"organization":1,"name":1}`, unique

## WorkflowVersion

Collection `workflowVersions`. Has `createdAt` and `updatedAt`.

| Field | Type | Notes |
|---|---|---|
| `organization` | id of Organization | required |
| `template` | id of WorkflowTemplate | required |
| `number` | number | required |
| `status` | string | one of: draft, published |
| `publishedAt` | date |  |
| `publishedBy` | id of User |  |
| `stages` | list of records |  |
| `nodes` | list of records |  |

Indexes:

- `{"template":1,"number":1}`, unique

