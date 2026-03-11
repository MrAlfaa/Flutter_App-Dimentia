const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['patient', 'guardian'], required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', UserSchema);
