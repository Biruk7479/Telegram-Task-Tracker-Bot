// Categories ("areas" in the notebook plan). Each belongs to an owner:
// 'zen' (user 1 alone), 'li' (user 2 alone) or 'lizen' (shared). A task's
// category list comes from whoever it is assigned to. The bot, the app and the
// website all add categories through here, so they behave the same way.
const config = require('../config');
const { Structure } = require('../database/models');

const OWNERS = ['li', 'zen', 'lizen'];
const MAX_NAME = 40;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Whose categories a task uses: shared for both, otherwise that person's.
const ownerForAssignees = (assignedTo = []) => {
  const ids = [...new Set(assignedTo.map(String))];
  if (ids.length !== 1) return 'lizen';
  return ids[0] === String(config.users.user1.id) ? 'zen' : 'li';
};

const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim();

const listAreas = (owner) => Structure.find(owner ? { owner } : {}).sort({ owner: 1, sort: 1 }).lean();

// Adds a category, or returns the existing one when the name is already there
// (ignoring case), so tapping "add" twice never makes duplicates.
async function addArea(owner, name) {
  const area = cleanName(name);
  if (!OWNERS.includes(owner)) throw badRequest(`owner must be one of ${OWNERS.join(', ')}`);
  if (!area) throw badRequest('the category needs a name');
  if (area.length > MAX_NAME) throw badRequest(`keep the category name under ${MAX_NAME} characters`);

  const existing = await Structure.find({ owner }).lean();
  const same = existing.find((a) => a.area.toLowerCase() === area.toLowerCase());
  if (same) return { area: same, created: false };

  const sort = existing.reduce((max, a) => Math.max(max, a.sort ?? 0), -1) + 1;
  try {
    const doc = await Structure.create({ owner, area, items: [], sort });
    return { area: doc.toObject(), created: true };
  } catch (err) {
    // Two adds at the same moment: the unique index lets one through.
    if (err?.code === 11000) {
      return { area: await Structure.findOne({ owner, area }).lean(), created: false };
    }
    throw err;
  }
}

module.exports = { OWNERS, MAX_NAME, ownerForAssignees, listAreas, addArea, cleanName };
