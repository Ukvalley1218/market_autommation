# API

Made by `npm run docs` from the routes themselves. Do not edit by hand.

Addresses start with `/api/v1`. In development, `/api/docs` shows the same list in a browser and can send requests.

- **Signing in:** `POST /auth/login` returns an access token (send it as `Authorization: Bearer …`) and sets a refresh cookie that scripts cannot read.
- **Answers:** `{ "data": …, "meta": … }`. Lists carry `meta.total`, `meta.page` and `meta.pageSize`.
- **Errors:** `{ "error": { "code", "message", "details", "requestId" } }`. `422` names the fields to fix, `409` means someone else changed the record first or a rule forbids it, `403` means the permission is missing. Records you may not see answer `404`.
- **Changing a record:** send back the `version` you read. A newer one on the server gives `409` instead of overwriting.
- **Permission:** the permission a route needs. The scope of that permission then limits which records it touches. "Signed in" routes only return your own data or data limited by your permissions.

## auth

| Method | Address | Permission |
|---|---|---|
| POST | `/auth/login` | None |
| POST | `/auth/refresh` | None |
| POST | `/auth/logout` | None |
| POST | `/auth/forgot-password` | None |
| POST | `/auth/reset-password` | None |
| POST | `/auth/activate` | None |
| GET | `/auth/me` | Signed in |
| PATCH | `/auth/me` | Signed in |
| POST | `/auth/change-password` | Signed in |
| GET | `/auth/sessions` | Signed in |
| DELETE | `/auth/sessions/:id` | Signed in |
| GET | `/auth/login-history` | Signed in |

## users

| Method | Address | Permission |
|---|---|---|
| GET | `/users` | `users.view` |
| POST | `/users` | `users.create` |
| PATCH | `/users/:id` | `users.edit` |
| POST | `/users/:id/resend-invitation` | `users.edit` |
| POST | `/users/:id/deactivate` | `users.edit` |
| POST | `/users/:id/reactivate` | `users.edit` |

## roles

| Method | Address | Permission |
|---|---|---|
| GET | `/roles/assignable` | `users.create` |
| GET | `/roles` | `roles.view` |
| POST | `/roles` | `roles.manage` |
| PATCH | `/roles/:id` | `roles.manage` |

## dashboard

| Method | Address | Permission |
|---|---|---|
| GET | `/dashboard` | `dashboard.view` |
| GET | `/dashboard/records/:metric` | `dashboard.view` |

## employees

| Method | Address | Permission |
|---|---|---|
| GET | `/employees/cards` | `employees.view` |
| GET | `/employees/export` | `employees.export` |
| POST | `/employees/import` | `employees.import` |
| GET | `/employees/:id/profile` | `employees.view` |
| POST | `/employees/:id/deactivate` | `employees.edit` |
| POST | `/employees/:id/reactivate` | `employees.edit` |
| GET | `/employees` | `employees.view` |
| GET | `/employees/:id` | `employees.view` |
| POST | `/employees` | `employees.create` |
| PATCH | `/employees/:id` | `employees.edit` |

## departments

| Method | Address | Permission |
|---|---|---|
| GET | `/departments` | `departments.view` |
| GET | `/departments/:id` | `departments.view` |
| POST | `/departments` | `departments.create` |
| PATCH | `/departments/:id` | `departments.edit` |

## designations

| Method | Address | Permission |
|---|---|---|
| GET | `/designations` | `designations.view` |
| GET | `/designations/:id` | `designations.view` |
| POST | `/designations` | `designations.create` |
| PATCH | `/designations/:id` | `designations.edit` |

## pods

| Method | Address | Permission |
|---|---|---|
| GET | `/pods/overview` | `pods.view` |
| GET | `/pods` | `pods.view` |
| GET | `/pods/:id` | `pods.view` |
| POST | `/pods` | `pods.create` |
| PATCH | `/pods/:id` | `pods.edit` |

## positions

| Method | Address | Permission |
|---|---|---|
| POST | `/positions/:id/holder` | `pods.assign` |
| GET | `/positions` | `pods.view` |
| GET | `/positions/:id` | `pods.view` |
| POST | `/positions` | `pods.create` |
| PATCH | `/positions/:id` | `pods.edit` |

## organization-tree

| Method | Address | Permission |
|---|---|---|
| GET | `/organization-tree` | `pods.view` |

## holidays

| Method | Address | Permission |
|---|---|---|
| GET | `/holidays` | `settings.view` |
| GET | `/holidays/:id` | `settings.view` |
| POST | `/holidays` | `settings.configure` |
| PATCH | `/holidays/:id` | `settings.configure` |
| DELETE | `/holidays/:id` | `settings.configure` |

## availability

| Method | Address | Permission |
|---|---|---|
| GET | `/availability/leave` | `availability.view` |
| POST | `/availability/leave` | `availability.edit` |
| POST | `/availability/leave/:id/decide` | `availability.approve` |
| POST | `/availability/leave/:id/cancel` | `availability.edit` |

## delegations

| Method | Address | Permission |
|---|---|---|
| GET | `/delegations` | `availability.view` |
| POST | `/delegations` | `availability.edit` |
| POST | `/delegations/:id/decide` | `availability.approve` |

## clients

| Method | Address | Permission |
|---|---|---|
| GET | `/clients/options/industries` | `clients.view` |
| GET | `/clients/:id/history` | `clients.view` |
| GET | `/clients` | `clients.view` |
| GET | `/clients/:id` | `clients.view` |
| POST | `/clients` | `clients.create` |
| PATCH | `/clients/:id` | `clients.edit` |

## handovers

| Method | Address | Permission |
|---|---|---|
| GET | `/handovers` | `handovers.view` |
| POST | `/handovers` | `handovers.create` |
| POST | `/handovers/:id/acknowledge` | `handovers.approve` |

## projects

| Method | Address | Permission |
|---|---|---|
| GET | `/projects` | `projects.view` |
| GET | `/projects/options/templates` | `projects.create` |
| GET | `/projects/options/services/:id` | `projects.create` |
| POST | `/projects/preview` | `projects.create` |
| POST | `/projects` | `projects.create` |
| GET | `/projects/:id` | `projects.view` |
| GET | `/projects/:id/board` | `projects.view` |
| GET | `/projects/:id/roadmap` | `projects.view` |
| GET | `/projects/:id/activity` | `projects.view` |
| PATCH | `/projects/:id` | `projects.edit` |
| POST | `/projects/:id/assign-ready` | `tasks.assign` |
| POST | `/projects/:id/stages/:order/sign-off` | `tasks.complete` |

## workflow-templates

| Method | Address | Permission |
|---|---|---|
| GET | `/workflow-templates` | `workflows.view` |
| POST | `/workflow-templates` | `workflows.create` |
| PATCH | `/workflow-templates/:id` | `workflows.edit` |
| POST | `/workflow-templates/:id/draft` | `workflows.edit` |
| POST | `/workflow-templates/import` | `workflows.import` |

## workflow-versions

| Method | Address | Permission |
|---|---|---|
| GET | `/workflow-versions/:id` | `workflows.view` |
| GET | `/workflow-versions/:id/check` | `workflows.view` |
| GET | `/workflow-versions/:id/export` | `workflows.export` |
| PUT | `/workflow-versions/:id` | `workflows.edit` |
| POST | `/workflow-versions/:id/publish` | `workflows.approve` |

## task-library

| Method | Address | Permission |
|---|---|---|
| GET | `/task-library/options/categories` | `library.view` |
| GET | `/task-library` | `library.view` |
| GET | `/task-library/:id` | `library.view` |
| POST | `/task-library` | `library.create` |
| PATCH | `/task-library/:id` | `library.edit` |

## tasks

| Method | Address | Permission |
|---|---|---|
| GET | `/tasks` | `tasks.view` |
| POST | `/tasks` | `tasks.create` |
| GET | `/tasks/:id` | `tasks.view` |
| GET | `/tasks/:id/dependencies` | `tasks.view` |
| PATCH | `/tasks/:id` | `tasks.edit` |
| POST | `/tasks/:id/assign` | `tasks.assign` |
| POST | `/tasks/:id/take-back` | `tasks.assign` |
| POST | `/tasks/:id/start` | `tasks.submit` |
| POST | `/tasks/:id/submit` | `tasks.submit` |
| POST | `/tasks/:id/approve` | `reviews.approve` |
| POST | `/tasks/:id/request-changes` | `reviews.reject` |
| POST | `/tasks/:id/complete` | `tasks.complete` |
| POST | `/tasks/:id/complete-external` | `tasks.complete` |
| POST | `/tasks/:id/skip` | `tasks.skip` |
| POST | `/tasks/:id/undo-skip` | `tasks.skip` |
| POST | `/tasks/:id/defer` | `tasks.defer` |
| POST | `/tasks/:id/bring-back` | `tasks.defer` |
| POST | `/tasks/:id/reopen` | `tasks.complete` |
| POST | `/tasks/:id/reassign` | `tasks.reassign` |
| POST | `/tasks/:id/tick` | `tasks.submit` |
| POST | `/tasks/:id/skip-subtask` | `tasks.skip` |
| POST | `/tasks/:id/watch` | `tasks.view` |
| POST | `/tasks/:id/comments` | `tasks.view` |

## people

| Method | Address | Permission |
|---|---|---|
| GET | `/people/employees` | Signed in |
| GET | `/people/users` | Signed in |

## reviews

| Method | Address | Permission |
|---|---|---|
| GET | `/reviews/summary` | `reviews.view` |
| GET | `/reviews` | `reviews.view` |

## approvals

| Method | Address | Permission |
|---|---|---|
| POST | `/approvals/:id/status` | `approvals.view` |
| GET | `/approvals` | `approvals.view` |
| GET | `/approvals/:id` | `approvals.view` |
| POST | `/approvals` | `approvals.create` |
| PATCH | `/approvals/:id` | `approvals.create` |

## attachments

| Method | Address | Permission |
|---|---|---|
| GET | `/attachments` | `documents.view` |
| POST | `/attachments/upload-url` | `documents.create` |
| POST | `/attachments/:id/complete` | `documents.create` |
| GET | `/attachments/:id/link` | `documents.view` |
| GET | `/attachments/:id/versions` | `documents.view` |
| DELETE | `/attachments/:id` | `documents.view` |

## files

| Method | Address | Permission |
|---|---|---|
| PUT | `/files/upload/:token` | None |
| GET | `/files/download/:token` | None |

## meetings

| Method | Address | Permission |
|---|---|---|
| POST | `/meetings/:id/actions/:item/task` | `meetings.edit` |
| GET | `/meetings` | `meetings.view` |
| GET | `/meetings/:id` | `meetings.view` |
| POST | `/meetings` | `meetings.create` |
| PATCH | `/meetings/:id` | `meetings.edit` |
| DELETE | `/meetings/:id` | `meetings.delete` |

## calendar

| Method | Address | Permission |
|---|---|---|
| GET | `/calendar` | `tasks.view` |

## workload

| Method | Address | Permission |
|---|---|---|
| GET | `/workload` | `workload.view` |
| GET | `/workload/options` | `workload.configure` |
| POST | `/workload/simulate` | `workload.configure` |

## recurring-tasks

| Method | Address | Permission |
|---|---|---|
| GET | `/recurring-tasks` | `recurring.view` |
| GET | `/recurring-tasks/:id` | `recurring.view` |
| POST | `/recurring-tasks` | `recurring.create` |
| PATCH | `/recurring-tasks/:id` | `recurring.edit` |

## automation

| Method | Address | Permission |
|---|---|---|
| GET | `/automation/options` | `automation.view` |
| GET | `/automation/runs` | `automation.view` |
| POST | `/automation/runs/:id/retry` | `automation.configure` |
| POST | `/automation/test` | `automation.configure` |
| GET | `/automation/rules` | `automation.view` |
| GET | `/automation/rules/:id` | `automation.view` |
| POST | `/automation/rules` | `automation.configure` |
| PATCH | `/automation/rules/:id` | `automation.configure` |
| DELETE | `/automation/rules/:id` | `automation.configure` |

## notifications

| Method | Address | Permission |
|---|---|---|
| GET | `/notifications` | Signed in |
| POST | `/notifications/read-all` | Signed in |
| POST | `/notifications/:id/read` | Signed in |
| GET | `/notifications/preferences` | Signed in |
| PUT | `/notifications/preferences` | Signed in |

## notification-templates

| Method | Address | Permission |
|---|---|---|
| GET | `/notification-templates` | `communication.view` |
| GET | `/notification-templates/:id` | `communication.view` |
| POST | `/notification-templates` | `communication.unavailable` |
| PATCH | `/notification-templates/:id` | `communication.configure` |

## communications

| Method | Address | Permission |
|---|---|---|
| POST | `/communications/:id/retry` | `communication.configure` |
| GET | `/communications` | `communication.view` |
| GET | `/communications/:id` | `communication.view` |

## reports

| Method | Address | Permission |
|---|---|---|
| GET | `/reports` | `reports.view` |
| GET | `/reports/:key` | `reports.view` |

## search

| Method | Address | Permission |
|---|---|---|
| GET | `/search` | Signed in |

## audit-logs

| Method | Address | Permission |
|---|---|---|
| GET | `/audit-logs` | `audit.view` |

## integrations

| Method | Address | Permission |
|---|---|---|
| GET | `/integrations` | `integrations.view` |
| PUT | `/integrations/whatsapp` | `integrations.configure` |
| POST | `/integrations/email/test` | `integrations.configure` |
| GET | `/integrations/webhooks` | `integrations.view` |
| GET | `/integrations/webhooks/:id` | `integrations.view` |
| POST | `/integrations/webhooks` | `integrations.configure` |
| PATCH | `/integrations/webhooks/:id` | `integrations.configure` |
| DELETE | `/integrations/webhooks/:id` | `integrations.configure` |

## settings

| Method | Address | Permission |
|---|---|---|
| GET | `/settings/basics` | Signed in |
| GET | `/settings` | `settings.view` |
| PATCH | `/settings` | `settings.configure` |
| GET | `/settings/system` | `settings.view` |

