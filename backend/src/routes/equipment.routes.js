const express = require('express');
const controller = require('../controllers/equipment.controller');
const {
  validateEquipmentBody,
  validateStatusBody,
  validateIdParam,
  requireJsonBody,
} = require('../middleware/validate.middleware');

const router = express.Router();

router.get('/', controller.list);
router.get('/:id', validateIdParam, controller.getById);
router.post('/', requireJsonBody, validateEquipmentBody, controller.create);
router.put('/:id', requireJsonBody, validateIdParam, validateEquipmentBody, controller.update);
router.patch('/:id/status', requireJsonBody, validateIdParam, validateStatusBody, controller.updateStatus);
router.delete('/:id', validateIdParam, controller.remove);

module.exports = router;
