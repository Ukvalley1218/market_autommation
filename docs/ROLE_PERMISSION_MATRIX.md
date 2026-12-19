# Role and permission matrix

Generated from `backend/src/modules/roles/role.defaults.js` by `npm run docs:permissions`. Do not edit by hand.

Each cell is the access scope. **Org** = all records, **Projects** = projects the person manages, **Assigned** = records assigned to them. When someone has several roles, the widest scope wins.

These defaults are proposals until the FRD is supplied (OPEN_DECISIONS D-04). The Client role is not created because the client portal is not enabled.

| Permission | Super Admin | Founder / Director | Operations Director | Project Manager | Employee | Checker / Reviewer | HR Executive | Viewer |
|---|---|---|---|---|---|---|---|---|
| dashboard.view | Org | Org | Org | Projects | Own | Own | Org | Org |
| employees.view | Org | Org | Org | Pod | – | – | Org | Org |
| employees.create | Org | – | Org | – | – | – | Org | – |
| employees.edit | Org | – | Org | – | – | – | Org | – |
| employees.delete | Org | – | – | – | – | – | Org | – |
| employees.export | Org | – | Org | – | – | – | Org | – |
| employees.import | Org | – | – | – | – | – | Org | – |
| departments.view | Org | Org | Org | Org | – | – | Org | Org |
| departments.create | Org | – | Org | – | – | – | Org | – |
| departments.edit | Org | – | Org | – | – | – | Org | – |
| designations.view | Org | Org | Org | Org | – | – | Org | Org |
| designations.create | Org | – | Org | – | – | – | Org | – |
| designations.edit | Org | – | Org | – | – | – | Org | – |
| pods.view | Org | Org | Org | Pod | – | – | Org | Org |
| pods.create | Org | – | Org | – | – | – | – | – |
| pods.edit | Org | – | Org | – | – | – | Org | – |
| pods.assign | Org | – | Org | – | – | – | Org | – |
| availability.view | Org | Org | Org | Pod | Own | – | Org | Org |
| availability.edit | Org | – | Org | – | Own | – | Org | – |
| availability.approve | Org | – | Org | – | – | – | Org | – |
| clients.view | Org | Org | Org | Projects | – | – | – | Org |
| clients.create | Org | – | Org | – | – | – | – | – |
| clients.edit | Org | – | Org | – | – | – | – | – |
| clients.delete | Org | – | – | – | – | – | – | – |
| clients.export | Org | – | Org | – | – | – | – | – |
| handovers.view | Org | Org | Org | Projects | – | – | – | Org |
| handovers.create | Org | – | Org | – | – | – | – | – |
| handovers.approve | Org | – | Org | Projects | – | – | – | – |
| projects.view | Org | Org | Org | Projects | Assigned | Assigned | – | Org |
| projects.create | Org | – | Org | Projects | – | – | – | – |
| projects.edit | Org | – | Org | Projects | – | – | – | – |
| projects.delete | Org | – | – | – | – | – | – | – |
| projects.assign | Org | – | Org | Projects | – | – | – | – |
| projects.export | Org | – | Org | – | – | – | – | – |
| workflows.view | Org | Org | Org | Org | – | – | – | Org |
| workflows.create | Org | – | Org | – | – | – | – | – |
| workflows.edit | Org | – | Org | – | – | – | – | – |
| workflows.import | Org | – | Org | – | – | – | – | – |
| workflows.export | Org | – | Org | – | – | – | – | – |
| workflows.approve | Org | – | Org | – | – | – | – | – |
| library.view | Org | Org | Org | Org | – | – | – | Org |
| library.create | Org | – | Org | – | – | – | – | – |
| library.edit | Org | – | Org | – | – | – | – | – |
| library.import | Org | – | Org | – | – | – | – | – |
| library.export | Org | – | Org | – | – | – | – | – |
| tasks.view | Org | Org | Org | Projects | Assigned | Assigned | – | Org |
| tasks.create | Org | – | Org | Projects | – | – | – | – |
| tasks.edit | Org | – | Org | Projects | – | – | – | – |
| tasks.assign | Org | – | Org | Projects | – | – | – | – |
| tasks.reassign | Org | – | Org | Projects | – | – | – | – |
| tasks.submit | Org | – | – | – | Assigned | – | – | – |
| tasks.complete | Org | – | – | Projects | – | – | – | – |
| tasks.skip | Org | – | Org | Projects | – | – | – | – |
| tasks.defer | Org | – | Org | Projects | – | – | – | – |
| reviews.view | Org | Org | Org | Projects | – | Assigned | – | Org |
| reviews.review | Org | – | – | – | – | Assigned | – | – |
| reviews.approve | Org | – | – | – | – | Assigned | – | – |
| reviews.reject | Org | – | – | – | – | Assigned | – | – |
| approvals.view | Org | Org | Org | Projects | – | – | – | Org |
| approvals.create | Org | – | Org | Projects | – | – | – | – |
| approvals.approve | Org | – | Org | Projects | – | – | – | – |
| approvals.reject | Org | – | Org | Projects | – | – | – | – |
| documents.view | Org | Org | Org | Projects | Assigned | Assigned | – | Org |
| documents.create | Org | – | Org | Projects | Assigned | – | – | – |
| documents.edit | Org | – | Org | Projects | – | – | – | – |
| documents.delete | Org | – | – | – | – | – | – | – |
| meetings.view | Org | Org | Org | Projects | Assigned | – | – | Org |
| meetings.create | Org | – | Org | Projects | – | – | – | – |
| meetings.edit | Org | – | Org | Projects | – | – | – | – |
| meetings.delete | Org | – | Org | Projects | – | – | – | – |
| workload.view | Org | Org | Org | Pod | Own | – | Org | Org |
| workload.configure | Org | – | Org | – | – | – | – | – |
| recurring.view | Org | Org | Org | Projects | – | – | – | Org |
| recurring.create | Org | – | Org | Projects | – | – | – | – |
| recurring.edit | Org | – | Org | Projects | – | – | – | – |
| automation.view | Org | – | Org | – | – | – | – | – |
| automation.configure | Org | – | Org | – | – | – | – | – |
| reports.view | Org | Org | Org | Projects | – | – | Org | Org |
| reports.export | Org | Org | Org | Projects | – | – | – | – |
| users.view | Org | Org | Org | – | – | – | – | – |
| users.create | Org | – | – | – | – | – | – | – |
| users.edit | Org | – | – | – | – | – | – | – |
| roles.view | Org | Org | – | – | – | – | – | – |
| roles.manage | Org | – | – | – | – | – | – | – |
| audit.view | Org | Org | – | – | – | – | – | – |
| audit.export | Org | – | – | – | – | – | – | – |
| communication.view | Org | – | Org | – | – | – | – | – |
| communication.configure | Org | – | – | – | – | – | – | – |
| integrations.view | Org | – | – | – | – | – | – | – |
| integrations.configure | Org | – | – | – | – | – | – | – |
| settings.view | Org | Org | – | – | – | – | – | – |
| settings.configure | Org | – | – | – | – | – | – | – |
