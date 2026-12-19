import mongoose from 'mongoose';

const clientSchema = new mongoose.Schema({
  organization: { type: mongoose.ObjectId, ref: 'Organization', required: true },
  code: { type: String, required: true },
  companyName: { type: String, required: true },
  industry: String,
  contactPerson: String, email: String, phone: String, website: String, address: String, notes: String,
  services: [String],
  onboardingDate: String,
  /** Sends the weekly progress email to the client. Off until someone turns it on. */
  weeklyReport: { type: Boolean, default: false },
  projectManager: { type: mongoose.ObjectId, ref: 'Employee' },
  pod: { type: mongoose.ObjectId, ref: 'Pod' },
  status: { type: String, enum: ['onboarding', 'active', 'on_hold', 'archived'], default: 'onboarding' },
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
clientSchema.index({ organization: 1, code: 1 }, { unique: true });

clientSchema.index({ organization: 1, companyName: 1 });

export const Client = mongoose.model('Client', clientSchema);
