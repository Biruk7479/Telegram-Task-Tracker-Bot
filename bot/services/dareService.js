// Dares: what the lower score has to do when a week settles. The list lives in
// the database so both of you can edit it from the app, the website or the
// bot; it starts with the samples in data/rewards.json (once only, so
// deleting every dare doesn't bring them back). Owed dares are kept on the
// loser's user record (pendingRewards) until someone marks them done.
const config = require('../config');
const samples = require('../data/rewards.json');
const { Dare, Meta, User } = require('../database/models');

const MAX_LENGTH = 200;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const cleanText = (text) => {
  const value = String(text ?? '').trim().replace(/\s+/g, ' ');
  if (!value) throw httpError(400, 'Write the dare first');
  if (value.length > MAX_LENGTH) throw httpError(400, `Keep it under ${MAX_LENGTH} characters`);
  return value;
};

async function seedDares() {
  if (await Meta.exists({ key: 'daresSeeded' })) return;
  if (!(await Dare.exists({}))) {
    await Dare.insertMany(samples.rewards.map((text) => ({ text })));
  }
  await Meta.updateOne({ key: 'daresSeeded' }, { $set: { value: true } }, { upsert: true });
}

const view = (d) => ({
  _id: String(d._id),
  text: d.text,
  addedBy: d.addedBy || '',
  addedByName: d.addedBy ? config.memberName(d.addedBy) : '',
});

async function listDares() {
  await seedDares();
  return (await Dare.find().sort({ createdAt: 1, _id: 1 }).lean()).map(view);
}

async function addDare(text, userId) {
  await seedDares();
  return view(await Dare.create({ text: cleanText(text), addedBy: String(userId || '') }));
}

async function updateDare(id, text) {
  const dare = await Dare.findById(id).catch(() => null);
  if (!dare) throw httpError(404, 'That dare is gone');
  dare.text = cleanText(text);
  await dare.save();
  return view(dare);
}

async function deleteDare(id) {
  const res = await Dare.deleteOne({ _id: id }).catch(() => ({ deletedCount: 0 }));
  if (!res.deletedCount) throw httpError(404, 'That dare is gone');
}

// A random dare for the week's loser; the starter list if the table is empty.
async function pickDare() {
  await seedDares();
  const list = (await Dare.find().select('text').lean()).map((d) => d.text);
  const pool = list.length ? list : samples.rewards;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Every dare still owed: [{ userId, name, index, dare }].
async function owedDares() {
  const users = await User.find({ telegramId: { $in: config.memberIds() } }).select('telegramId pendingRewards').lean();
  return users.flatMap((u) => (u.pendingRewards || []).map((dare, index) => ({
    userId: u.telegramId, name: config.memberName(u.telegramId), index, dare,
  })));
}

// Marks one owed dare as done (removes it). index and dare must both match,
// so a stale screen can't remove the wrong one.
async function completeOwed(userId, index, dare) {
  const user = await User.findOne({ telegramId: String(userId) });
  const list = user?.pendingRewards || [];
  const i = Number(index);
  if (!user || !Number.isInteger(i) || list[i] !== dare) throw httpError(409, 'That dare was already marked done — refresh');
  list.splice(i, 1);
  user.pendingRewards = list;
  await user.save();
  return owedDares();
}

module.exports = { seedDares, listDares, addDare, updateDare, deleteDare, pickDare, owedDares, completeOwed, MAX_LENGTH };
