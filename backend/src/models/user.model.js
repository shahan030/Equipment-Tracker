const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const USER_RULES = { nameMaxLength: 60, emailMaxLength: 254, passwordMinLength: 8, passwordMaxLength: 72 };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: USER_RULES.nameMaxLength },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      maxlength: USER_RULES.emailMaxLength,
      match: [EMAIL_PATTERN, 'Enter a valid email address'],
    },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true, versionKey: false },
);

userSchema.index({ email: 1 }, { unique: true });

userSchema.statics.hashPassword = (password) => bcrypt.hash(password, 12);

userSchema.methods.verifyPassword = function (password) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => ({
    _id: String(ret._id),
    name: ret.name,
    email: ret.email,
    createdAt: ret.createdAt?.toISOString(),
  }),
});

const User = mongoose.model('User', userSchema);

module.exports = { User, USER_RULES, EMAIL_PATTERN };
