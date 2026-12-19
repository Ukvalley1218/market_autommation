import { checkDefinition, readImport } from '../modules/workflows/definition.js';
import { WorkflowTemplate, WorkflowVersion } from '../modules/workflows/workflow.models.js';

/** The eight approved stages. Their workstreams and 2,433 activities come only from pm.json (BR-031). */
export const STAGES = [
  ['Onboarding – Before Meeting 1', 0, 0, 'onboarding'], ['Day 1 – Meeting 1', 1, 1, 'onboarding'], ['Day 2–4 – Brand, Research, Strategy and Accounts', 2, 4, 'active'], ['Day 5 – Meeting 2 and Approval', 5, 5, 'active'],
  ['Day 6–9 – Creation and Setup', 6, 9, 'active'], ['Day 9 – Quality Check', 9, 9, 'under_review'], ['Day 10 – Meeting 3 and Go-Live', 10, 10, 'go_live'], ['After Go-Live – Ongoing Operations', 11, 24, 'ongoing'],
];
/* DEMONSTRATION tasks. [stage, workstream, service, execution role, checker role, [title, minutes, startDay, dueDay, needs?, subtasks?]...] */
const draft = ['Draft a first version', 'Check it against the brief', 'Prepare the files for review'];
const WORK = [
  [1, 'Client intake', null, 'CO', 'PO', ['Client handed over to the PM', 30, 0, 0], ['Collect brand assets', 90, 0, 0, ['Client handed over to the PM'], ['Logo files', 'Brand colours and fonts', 'Existing photos']], ['Confirm access details', 45, 0, 0, ['Client handed over to the PM']]],
  [2, 'Kick-off', null, 'CO', 'SU', ['Prepare kick-off notes', 60, 1, 1], ['Share meeting summary', 45, 1, 1, ['Prepare kick-off notes']]],
  [3, 'Market research', null, 'MR', 'PO', ['Map competitor positioning', 240, 2, 3], ['Summarise audience segments', 180, 2, 3], ['Draft research report', 240, 3, 4, ['Map competitor positioning', 'Summarise audience segments'], draft]],
  [3, 'Brand identity', null, 'GD', 'SMF', ['Refine logo usage', 180, 2, 2], ['Build colour and type guide', 240, 3, 4, ['Refine logo usage'], draft], ['Design post templates', 300, 3, 4, ['Refine logo usage'], draft]],
  [3, 'Search strategy', 'SEO', 'SE', 'DV', ['Run keyword research', 240, 2, 3], ['Audit site structure', 180, 2, 3], ['Plan answer-engine content', 180, 4, 4, ['Run keyword research']]],
  [3, 'Social accounts', 'Social media', 'SML', 'SMF', ['Set up LinkedIn page', 90, 2, 3], ['Set up Pinterest boards', 90, 3, 4]],
  [4, 'Strategy approval', null, 'PF', 'PO', ['Prepare media plan', 180, 5, 5], ['Record strategy feedback', 60, 5, 5, ['Prepare media plan']]],
  [5, 'Social content', 'Social media', 'SMF', 'SML', ['Write launch captions', 180, 6, 7], ['Draft content calendar', 180, 6, 7, [], draft], ['Schedule first week of posts', 120, 8, 9, ['Write launch captions', 'Draft content calendar']]],
  [5, 'Creative production', 'Social media', 'GD', 'SML', ['Design carousel set', 300, 6, 7, [], draft], ['Design ad creatives', 300, 7, 8, [], draft], ['Export final artwork', 90, 9, 9, ['Design carousel set', 'Design ad creatives']]],
  [5, 'Video', 'Social media', 'SMV', 'GD', ['Edit launch reel', 300, 6, 8, [], draft], ['Set up YouTube channel', 90, 6, 7], ['Write video descriptions', 90, 8, 9, ['Edit launch reel']]],
  [5, 'Website', 'Website', 'DV', 'SE', ['Build landing page', 480, 6, 8, [], ['Build the layout', 'Add the content', 'Check on a phone']], ['Connect lead form', 120, 8, 9, ['Build landing page']], ['Add analytics tags', 90, 8, 9, ['Build landing page']]],
  [5, 'Paid campaigns', 'Paid advertising', 'PF', 'PO', ['Build campaign structure', 240, 6, 7], ['Set up conversion tracking', 120, 7, 8], ['Write ad copy', 150, 7, 9, ['Build campaign structure']]],
  [6, 'Quality check', null, 'SU', 'DV', ['Test lead journey', 120, 9, 9], ['Check links and forms', 120, 9, 9]],
  [7, 'Go-live', 'Website', 'DV', 'PF', ['Publish website', 90, 10, 10], ['Verify live tracking', 60, 10, 10, ['Publish website']]],
  [7, 'Campaign launch', 'Paid advertising', 'PF', 'PO', ['Confirm spend limits', 30, 10, 10], ['Launch campaigns', 90, 10, 10, ['Confirm spend limits']]],
  [8, 'Reporting', 'SEO', 'SE', 'PF', ['Review ranking changes', 120, 12, 16], ['Prepare search report', 180, 17, 22, ['Review ranking changes']]],
  [8, 'Community', 'Social media', 'SMF', 'SU', ['Publish first month of posts', 240, 11, 20], ['Report social results', 120, 20, 24]],
  [8, 'Optimisation', 'Paid advertising', 'PF', 'PO', ['Review campaign results', 120, 14, 18], ['Refresh ad audiences', 150, 18, 22, ['Review campaign results']]],
];

export function sampleWorkflow() {
  const keys = new Map();
  WORK.forEach(([, , , , , ...tasks], w) => tasks.forEach(([title], i) => keys.set(title, `DEMO-${w + 1}.${i + 1}`)));
  return {
    stages: STAGES.map(([title, dayStart, dayEnd, projectStatus], s) => ({
      title, dayStart, dayEnd, projectStatus,
      workstreams: WORK.filter(([stage]) => stage === s + 1).map(([, name, service, executionRole, checkerRole, ...tasks]) => ({
        title: name, service: service ?? undefined,
        tasks: tasks.map(([t, estimatedMinutes, startDay, dueDay, needs = [], subtasks = []]) => ({ key: keys.get(t), title: t, executionRole, checkerRole, estimatedMinutes, startDay, dueDay, dependsOn: needs.map((n) => keys.get(n)), subtasks: subtasks.map((x, i) => ({ key: `${keys.get(t)}.${i + 1}`, title: x })), ...(title.startsWith('After') && { requiredReport: 'A short summary of what was done and the result.' }) })),
      })),
    })),
  };
}

export async function seedSampleWorkflow(organization, roles) {
  const existing = await WorkflowTemplate.findOne({ organization, isDemo: true });
  if (existing) return existing;
  const { problems: _p, ...definition } = readImport(sampleWorkflow());
  const report = checkDefinition(definition, roles);
  if (!report.isValid) throw new Error(`The sample workflow is wrong: ${JSON.stringify(report.problems)}`);
  const template = await WorkflowTemplate.create({ organization, name: 'Sample marketing launch (demonstration)', description: 'Example tasks for trying the system. These are not the approved Growth Valley activities.', isDemo: true });
  await WorkflowVersion.create({ organization, template: template._id, number: 1, status: 'published', publishedAt: new Date(), ...definition });
  return template;
}
