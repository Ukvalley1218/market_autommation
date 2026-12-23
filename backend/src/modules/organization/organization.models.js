import mongoose from 'mongoose';

const { ObjectId } = mongoose;
const organizationRef = { type: ObjectId, ref: 'Organization', required: true };

export const Organization = mongoose.model('Organization', new mongoose.Schema({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  timeZone: { type: String, required: true },
  /** 0 = Sunday. The working week is provisional: docs/OPEN_DECISIONS.md (D-07). */
  workingDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] },
  dailyCapacityMinutes: { type: Number, default: 480 },
  /** When on, a stage opens the next one only after the PM signs it off: docs/OPEN_DECISIONS.md (D-05). */
  requireStageSignOff: { type: Boolean, default: false },
  uploads: { maxFilesPerTask: { type: Number, default: 60 }, maxFileMiB: { type: Number, default: 32 }, maxSvgMiB: { type: Number, default: 2 }, allowOffice: { type: Boolean, default: false } },
  escalation: {
    isActive: { type: Boolean, default: true },
    overdueDays: { type: Number, default: 1 }, reviewHours: { type: Number, default: 24 }, blockedDays: { type: Number, default: 2 }, capacityPercent: { type: Number, default: 120 },
    recipients: { type: [String], default: ['manager', 'operations'] },
  },
  features: { whatsapp: { type: Boolean, default: false }, webhooks: { type: Boolean, default: false }, automation: { type: Boolean, default: true } },
}, { timestamps: true }));

export const Holiday = mongoose.model('Holiday', new mongoose.Schema({
  organization: organizationRef, name: { type: String, required: true }, date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
}, { timestamps: true }).index({ organization: 1, date: 1 }, { unique: true }));

/** A job title and, through `key`, the execution and checker role used by workflow tasks. */
export const Designation = mongoose.model('Designation', new mongoose.Schema({
  organization: organizationRef,
  key: { type: String, required: true, uppercase: true, trim: true },
  name: { type: String, required: true },
  department: { type: ObjectId, ref: 'Department' },
  /** False for PMs and the Operations Director, who never hold execution tasks (BR-007, BR-008). */
  canExecute: { type: Boolean, default: true },
  canCheck: { type: Boolean, default: true },
  requiredSkills: [String],
  dailyCapacityMinutes: Number,
  isActive: { type: Boolean, default: true },
}, { timestamps: true }).index({ organization: 1, key: 1 }, { unique: true }));

export const Leave = mongoose.model('Leave', new mongoose.Schema({
  organization: organizationRef,
  employee: { type: ObjectId, ref: 'Employee', required: true },
  type: { type: String, enum: ['leave', 'unavailable'], default: 'leave' },
  from: { type: String, required: true }, to: { type: String, required: true },
  reason: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
  decidedBy: { type: ObjectId, ref: 'User' }, decidedAt: Date,
}, { timestamps: true, collection: 'employeeAvailability' }).index({ organization: 1, status: 1, from: 1 }).index({ employee: 1, from: 1 }));

export const Delegation = mongoose.model('Delegation', new mongoose.Schema({
  organization: organizationRef,
  from: { type: ObjectId, ref: 'Employee', required: true }, to: { type: ObjectId, ref: 'Employee', required: true },
  startDate: { type: String, required: true }, endDate: { type: String, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  decidedBy: { type: ObjectId, ref: 'User' }, decidedAt: Date, movedTasks: Number,
}, { timestamps: true }).index({ organization: 1, status: 1, createdAt: -1 }));

const departmentSchema = new mongoose.Schema({
  organization: organizationRef, name: { type: String, required: true }, isActive: { type: Boolean, default: true },
}, { timestamps: true });
departmentSchema.index({ organization: 1, name: 1 }, { unique: true });
export const Department = mongoose.model('Department', departmentSchema);

const podSchema = new mongoose.Schema({
  organization: organizationRef, name: { type: String, required: true }, description: String, isActive: { type: Boolean, default: true },
}, { timestamps: true });
podSchema.index({ organization: 1, name: 1 }, { unique: true });
export const Pod = mongoose.model('Pod', podSchema);

const employeeSchema = new mongoose.Schema({
  organization: organizationRef,
  code: { type: String, required: true },
  name: { type: String, required: true },
  email: String,
  phone: String,
  joiningDate: String,
  skills: [String],
  notes: String,
  /** Title of the seat the person holds, kept for display and history. */
  designation: String,
  department: { type: ObjectId, ref: 'Department' },
  pod: { type: ObjectId, ref: 'Pod' },
  employmentStatus: { type: String, enum: ['active', 'inactive'], default: 'active' },
  availability: { type: String, enum: ['available', 'on_leave', 'unavailable'], default: 'available' },
  /** Blank means the organisation default. */
  dailyCapacityMinutes: Number,
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
employeeSchema.index({ organization: 1, code: 1 }, { unique: true });
employeeSchema.index({ organization: 1, pod: 1, employmentStatus: 1 });
/** The seat this person holds now. The seat owns the link; this only reads it. */
employeeSchema.virtual('position', { ref: 'Position', localField: '_id', foreignField: 'holder', justOne: true });
export const Employee = mongoose.model('Employee', employeeSchema);

/** A seat in the organisation. It outlives whoever holds it, and can be vacant. */
const positionSchema = new mongoose.Schema({
  organization: organizationRef,
  code: { type: String, required: true },
  title: { type: String, required: true },
  designation: { type: ObjectId, ref: 'Designation' },
  reportsTo: { type: ObjectId, ref: 'Position', default: null },
  /** Overrides the designation: a learner can execute but not check. */
  canCheck: { type: Boolean, default: true },
  department: { type: ObjectId, ref: 'Department', required: true },
  /** Null for shared positions. */
  pod: { type: ObjectId, ref: 'Pod', default: null },
  holder: { type: ObjectId, ref: 'Employee', default: null },
  /** False when the seat is planned but not filled (BR-015 resolves it to its backup). */
  isOccupied: { type: Boolean, default: true },
  backupPosition: { type: ObjectId, ref: 'Position', default: null },
}, { timestamps: true });
positionSchema.index({ organization: 1, code: 1 }, { unique: true });
export const Position = mongoose.model('Position', positionSchema);
