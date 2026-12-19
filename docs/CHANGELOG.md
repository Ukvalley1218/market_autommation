# Changes

## 0.1.0 – not released

First version, with all ten phases.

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
