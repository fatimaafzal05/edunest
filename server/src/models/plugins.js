import mongoose from 'mongoose';

// Every tenant document carries schoolId (and optionally campusId).
export function tenant(schema, { campus = true } = {}) {
  schema.add({ schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true } });
  if (campus) schema.add({ campusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', index: true } });
  schema.set('timestamps', true);
}

export const ObjectId = mongoose.Schema.Types.ObjectId;
