# Design system

All colours, radii and shadows are tokens in `frontend/src/styles/index.css`. Components use token names only, so light and dark stay in step.

| Token | Use |
|---|---|
| `canvas`, `card`, `elevated`, `sidebar` | Surfaces |
| `ink`, `subtle`, `on-canvas` | Text: main, secondary on cards, secondary on the page |
| `primary`, `primary-soft`, `primary-text` | Main actions and what is selected (teal) |
| `success`, `warning`, `danger`, `info` | States, always with a word or icon |
| `chart-*` | Charts, checked for colour blindness |

- Fonts: Plus Jakarta Sans for headings, Inter for the rest, 14 px base.
- Radius: cards 16, buttons and fields 10, dialogs 16.
- Motion: 150–220 ms. `prefers-reduced-motion` switches it off.
- Touch targets are at least 44 px on touch screens. Layouts work from 360 px.

## Shared parts

| Part | Use it for |
|---|---|
| `ResourcePage` | A list with search, filters, form and delete, described by props |
| `DataForm`, `FormModal` | Forms described by a list of fields |
| `QueryView`, `EmptyState`, `ErrorState` | Loading, empty and error states |
| `StatusBadge` | Any status: colour and text together |
| `FlowGraph` | Workflow, roadmap and organization diagrams |
| `Guide` | The on-screen guide |

## The on-screen guide

`components/guide/steps.js` reads what is on the screen and makes one step for each section and field. The words are in `help.js`, keyed by page path, section heading and field label. A new page or form is therefore covered at once; to explain it better, add its path, heading or label to `help.js`. A label means the same wherever it appears, so write text that is true in every form that uses it.

## Wording

Plain, short, sentence case. Buttons say what they do. Errors say what to do next.
