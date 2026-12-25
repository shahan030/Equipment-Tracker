const EVENTS = require('./events');

let io = null;

function setIO(server) {
  io = server;
}

// Every event says who made the change and which browser tab it came from.
function emit(event, payload, actor) {
  io?.emit(event, {
    ...payload,
    by: actor?.user ? { id: actor.user.id, name: actor.user.name } : null,
    clientId: actor?.clientId ?? null,
  });
}

function disconnectSession(jti) {
  for (const socket of io?.sockets.sockets.values() ?? []) {
    if (socket.data.user?.jti === jti) socket.disconnect(true);
  }
}

module.exports = {
  setIO,
  disconnectSession,
  emitEquipmentCreated: (record, actor) => emit(EVENTS.EQUIPMENT_CREATED, { record }, actor),
  emitEquipmentUpdated: (record, actor) => emit(EVENTS.EQUIPMENT_UPDATED, { record }, actor),
  emitEquipmentDeleted: (equipment, actor) =>
    emit(EVENTS.EQUIPMENT_DELETED, { id: String(equipment._id), name: equipment.name }, actor),
};
