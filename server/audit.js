// One place for recording staff/admin control actions. Details are free text but capped.
const db = require('./db');
const { clean } = require('./util');

async function recordAudit(actorId, action, targetType, targetId, detail) {
  await db.prepare(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, detail)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    actorId ? Number(actorId) : null,
    clean(action, 60),
    targetType ? clean(targetType, 40) : null,
    targetId ? Number(targetId) : null,
    clean(detail, 240)
  );
}

module.exports = { recordAudit };
