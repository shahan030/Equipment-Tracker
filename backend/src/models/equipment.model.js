const mongoose = require('mongoose');

const EQUIPMENT_STATUSES = ['Available', 'In Use', 'Maintenance'];
const EQUIPMENT_RULES = { nameMaxLength: 100, typeMaxLength: 50 };

const equipmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Equipment name is required'],
      trim: true,
      maxlength: [EQUIPMENT_RULES.nameMaxLength, 'Name must be at most 100 characters'],
    },
    type: {
      type: String,
      required: [true, 'Equipment type is required'],
      trim: true,
      maxlength: [EQUIPMENT_RULES.typeMaxLength, 'Type must be at most 50 characters'],
    },
    status: {
      type: String,
      required: true,
      default: 'Available',
      enum: {
        values: EQUIPMENT_STATUSES,
        message: `Status must be one of: ${EQUIPMENT_STATUSES.join(', ')}`,
      },
    },
  },
  { timestamps: true, versionKey: false },
);

equipmentSchema.index({ createdAt: -1 });
equipmentSchema.index({ status: 1, createdAt: -1 });

equipmentSchema.set('toJSON', {
  transform: (_doc, ret) => ({
    ...ret,
    _id: String(ret._id),
    createdAt: ret.createdAt?.toISOString(),
    updatedAt: ret.updatedAt?.toISOString(),
  }),
});

const Equipment = mongoose.model('Equipment', equipmentSchema);

module.exports = { Equipment, EQUIPMENT_STATUSES, EQUIPMENT_RULES };
