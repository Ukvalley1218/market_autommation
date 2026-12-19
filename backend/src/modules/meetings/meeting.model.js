import mongoose from 'mongoose';

const { ObjectId } = mongoose;
const meetingSchema = new mongoose.Schema({
  organization: { type: ObjectId, ref: 'Organization', required: true },
  title: { type: String, required: true },
  project: { type: ObjectId, ref: 'Project' },
  type: { type: String, enum: ['internal', 'client', 'project', 'strategy', 'review', 'operations'], default: 'client' },
  client: { type: ObjectId, ref: 'Client' },
  startsAt: { type: Date, required: true },
  durationMinutes: { type: Number, default: 60 },
  organizer: { type: ObjectId, ref: 'Employee' },
  participants: [{ type: ObjectId, ref: 'Employee' }],
  agenda: String, link: String, minutes: String, decisions: String, followUpDate: String,
  actionItems: [{ title: { type: String, required: true }, owner: { type: ObjectId, ref: 'Employee' }, dueDate: String, task: { type: ObjectId, ref: 'Task' } }],
  status: { type: String, enum: ['scheduled', 'held', 'cancelled'], default: 'scheduled' },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
meetingSchema.index({ organization: 1, startsAt: 1 });

export const Meeting = mongoose.model('Meeting', meetingSchema);
