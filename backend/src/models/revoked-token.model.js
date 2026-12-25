const mongoose = require('mongoose');

// Tokens signed out before they expired. MongoDB deletes each entry at `expiresAt` (TTL index).
const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

revokedTokenSchema.index({ jti: 1 }, { unique: true });
revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RevokedToken = mongoose.model('RevokedToken', revokedTokenSchema);

module.exports = { RevokedToken };
