# Changes

## 0.1.0 – not released

First version, with all ten phases.

### 24 December 2026

Added
- A pod can be created inside the new project wizard when there is none.
- The wizard and the workflow builder say how days are counted: day 0 is the start date.

Changed
- "Bring back" returns a task to the person it was assigned to, if it can still start.
- A task recorded as done elsewhere shows "Review skipped" instead of the checker's name.
- Sending an invitation, resend or test email answers within about ten seconds.

Fixed
- Team pods, the dashboard, workload and hiring reports counted positions as filled although nobody held them.
- People in positions whose pod was removed were not chosen automatically for new projects.

### 23 December 2026

Changed
- Every kind of notification is emailed by default. People can turn each one off in their preferences; saved preferences are kept.
- The test email is sent at once and says why when it fails. A failed invitation email no longer looks like a failed invitation.

Fixed
- On Vercel, queued mail, reminders and summaries were never sent. Mail now goes out after each change, and a schedule runs the other jobs every 15 minutes.
- A copy of the app without a mail server marked emails as sent. They now stay queued for one that can send them, for up to three days.

### 18 December 2026

Added
- On-screen guide: a tour, an explanation of every page, and of every field in forms, with the part highlighted.
- Browser tests of real work, accessibility checks, and a speed test at full size.
- Container files, server scripts, GitHub workflows and these documents.

Fixed
- Switching between lists on one page, such as Time off and Handed-over work, could stop the page with "Invalid time value".
- A fault on one page no longer takes the whole app down.
- Clicking a result right after typing in a search box could bring you back to the list.
- My Tasks showed long-finished work first. It now opens with open tasks.
- Messages such as "Task completed" came late.
- Report filters asked for projects that some roles may not see.
- Text contrast, board counters and other accessibility faults.

Changed
- Browser tests have their own database. Before this they added records named "E2E …" to the development database.
