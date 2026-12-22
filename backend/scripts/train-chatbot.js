/**
 * Script train mô hình chatbot thủ công:
 *   npm run train:chatbot
 * Đọc data/chatbot/training-data.js, train TF-IDF + Softmax và ghi data/chatbot/model.json.
 */

const chatbotService = require('../services/chatbot/chatbot.service');

function main() {
  const startedAt = Date.now();
  chatbotService.trainAndCache({
    force: true,
    log: (line) => console.log(line)
  });

  const info = chatbotService.getModelInfo();
  console.log('\n=== Kết quả huấn luyện ===');
  console.log(`Thuật toán        : ${info.algorithm}`);
  console.log(`Số intent         : ${info.intents}`);
  console.log(`Số mẫu            : ${info.metrics.samples}`);
  console.log(`Số đặc trưng      : ${info.metrics.features}`);
  console.log(`Số epoch          : ${info.metrics.epochs}`);
  console.log(`Loss cuối         : ${info.metrics.finalLoss}`);
  console.log(`Accuracy (train)  : ${(info.metrics.trainAccuracy * 100).toFixed(1)}%`);
  console.log(`Accuracy (valid)  : ${(info.metrics.validationAccuracy * 100).toFixed(1)}%`);
  console.log(`Ngưỡng tin cậy    : ${info.minConfidence}`);
  console.log(`Thời gian         : ${((Date.now() - startedAt) / 1000).toFixed(2)}s`);

  const demos = [
    'Làm sao để tải văn bằng pdf?',
    'Quét mã QR kiểm tra văn bằng thế nào?',
    'Nhà tuyển dụng có cần đăng nhập không?',
    'Quên mật khẩu thì làm sao?',
    'Phí gas là gì?',
    'Hôm nay trời có mưa không?'
  ];

  console.log('\n=== Thử nghiệm dự đoán ===');
  demos.forEach((question) => {
    const result = chatbotService.predict(question);
    console.log(`- "${question}" -> [${result.tag}] (${(result.confidence * 100).toFixed(1)}%) ${result.accepted ? 'OK' : 'FALLBACK'}`);
  });
}

main();
