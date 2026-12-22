const express = require('express');
const chatController = require('../controllers/chat.controller');

const router = express.Router();

router.post('/message', chatController.sendMessage);
router.get('/status', chatController.getStatus);

module.exports = router;
