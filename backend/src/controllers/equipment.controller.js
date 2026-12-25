const asyncHandler = require('../utils/async-handler');
const service = require('../services/equipment.service');

// Who made the change. X-Client-Id lets the browser tab that made it skip its own event.
function actorOf(req) {
  const clientId = req.get('x-client-id');
  return { user: req.user, clientId: clientId && clientId.length <= 64 ? clientId : null };
}

exports.list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.listEquipment(req.query) });
});

exports.getById = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getEquipmentById(req.params.id) });
});

exports.create = asyncHandler(async (req, res) => {
  const equipment = await service.createEquipment(req.body, actorOf(req));
  res.status(201).json({ success: true, data: equipment });
});

exports.update = asyncHandler(async (req, res) => {
  const equipment = await service.updateEquipment(req.params.id, req.body, actorOf(req));
  res.json({ success: true, data: equipment });
});

exports.updateStatus = asyncHandler(async (req, res) => {
  const equipment = await service.updateEquipmentStatus(req.params.id, req.body.status, actorOf(req));
  res.json({ success: true, data: equipment });
});

exports.remove = asyncHandler(async (req, res) => {
  await service.deleteEquipment(req.params.id, actorOf(req));
  res.status(204).send();
});
