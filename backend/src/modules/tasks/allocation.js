import { Employee, Pod, Position } from '../organization/organization.models.js';

/** Every position with its holder. One whose pod no longer exists counts as shared, as the Team Pods page shows it. */
export async function loadSeats(organization) {
  const [seats, pods] = await Promise.all([Position.find({ organization }).sort('code').populate('designation').populate('holder').lean(), Pod.find({ organization }).distinct('_id')]);
  const known = new Set(pods.map(String));
  return seats.map((s) => (s.pod && !known.has(String(s.pod)) ? { ...s, pod: null } : s));
}

/**
 * Finds the person for a role: their pod's seat, then a shared seat, following vacant seats to their backup (BR-015).
 * `not` is a person who may not be chosen, which keeps the checker different from the doer (BR-006).
 * A checker may come from another pod when nobody in this one is left.
 * With no pod, every position for the role counts, and those held by `members` come first.
 */
export function resolveRole(role, pod, seats, { checking = false, not = null, members = [] } = {}) {
  const byId = new Map(seats.map((s) => [String(s._id), s]));
  const samePod = (s) => s.pod && String(s.pod) === String(pod);
  const matching = seats.filter((s) => s.designation?.key === role);
  if (!matching.length) return { problem: `There is no ${role} position.` };
  const picked = new Set(members.map(String));
  const isPicked = (s) => picked.has(String(s.holder?._id));
  const order = pod
    ? [...matching.filter(samePod), ...matching.filter((s) => !s.pod), ...(checking ? matching.filter((s) => s.pod && !samePod(s)) : [])]
    : [...matching.filter(isPicked), ...matching.filter((s) => !isPicked(s))];
  let reason = pod ? `No one in this pod holds ${role}.` : `No one holds ${role}.`;
  for (const seat of order) {
    let at = seat, via = !pod ? (isPicked(seat) ? 'member' : 'seat') : samePod(seat) ? 'seat' : seat.pod ? 'other_pod' : 'shared';
    for (let hops = 0; at && !at.holder && hops < 5; hops += 1) { at = byId.get(String(at.backupPosition)); via = 'backup'; }
    const person = at?.holder;
    if (!person || person.employmentStatus !== 'active') { reason = `${seat.code} is not filled and has no available backup.`; continue; }
    if (checking && at.canCheck === false) { reason = `${person.name} cannot check work yet.`; continue; }
    if (not && String(person._id) === String(not)) { reason = `${person.name} would be checking their own work.`; continue; }
    return { employee: person, via, seat: at.code, warning: person.availability === 'available' ? null : `${person.name} is not available right now.` };
  }
  return { problem: reason };
}

/** Checks a chosen doer and checker against the rules. Returns the message to show, or null. */
export async function allocationProblem(organization, assigneeId, checkerId) {
  if (!assigneeId) return 'Choose who does this task.';
  if (!checkerId) return 'Choose who checks this task.';
  if (String(assigneeId) === String(checkerId)) return 'The checker must be a different person (BR-006).';
  const people = await Employee.find({ _id: { $in: [assigneeId, checkerId] }, organization, employmentStatus: 'active' }).lean();
  if (people.length !== 2) return 'One of these people is no longer active.';
  const seats = await Position.find({ organization, holder: assigneeId }).populate('designation').lean();
  const barred = seats.find((s) => s.designation && !s.designation.canExecute);
  return barred ? `${barred.designation.name}s cannot hold execution tasks (BR-007, BR-008).` : null;
}
