const chatbotService = require('../services/chatbot/chatbot.service');

/**
 * Chatbot hướng dẫn sử dụng dựa trên mô hình học máy nội bộ
 * (TF-IDF + hồi quy Softmax, tự train từ data/chatbot/training-data.js).
 */
exports.sendMessage = (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

  if (!message) {
    return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung câu hỏi.' });
  }
  if (message.length > 1000) {
    return res.status(400).json({ success: false, message: 'Câu hỏi vượt quá 1000 ký tự.' });
  }

  try {
    const prediction = chatbotService.predict(message, history);
    return res.json({
      success: true,
      answer: prediction.answer,
      intent: prediction.tag,
      confidence: prediction.confidence,
      accepted: prediction.accepted,
      source: prediction.source,
      matches: prediction.accepted ? 1 : 0,
      candidates: prediction.candidates
    });
  } catch (error) {
    console.error('Guide chatbot error:', error);
    return res.status(500).json({
      success: false,
      message: 'Không thể xử lý câu hỏi. Vui lòng thử lại sau.'
    });
  }
};

exports.getStatus = (req, res) => {
  try {
    return res.json({ success: true, model: chatbotService.getModelInfo() });
  } catch (error) {
    console.error('Guide chatbot status error:', error);
    return res.status(500).json({ success: false, message: 'Không đọc được thông tin mô hình.' });
  }
};
