/**
 * Dịch vụ chatbot: nạp / tự động train mô hình phân loại ý định và trả lời câu hỏi.
 * Mô hình được lưu tại data/chatbot/model.json. Khi dữ liệu huấn luyện thay đổi
 * (hoặc chưa có file mô hình), service sẽ tự động train lại.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalize, extractFeatures } = require('./text');
const { vectorize, softmax, trainModel } = require('./trainer');

const DATA_PATH = path.join(__dirname, '../../data/chatbot/training-data.js');
const MODEL_PATH = path.join(__dirname, '../../data/chatbot/model.json');

// Ngưỡng độ tin cậy tối thiểu để chấp nhận câu trả lời từ mô hình
const MIN_CONFIDENCE = Number(process.env.CHATBOT_MIN_CONFIDENCE || 0.42);
const FALLBACK_ANSWER = 'Mình chưa tìm thấy nội dung phù hợp trong cơ sở hướng dẫn hiện tại. Bạn mô tả cụ thể hơn vấn đề, hoặc mở mục “Liên hệ hỗ trợ” để gửi yêu cầu đến quản trị viên.';

let cache = null;

function loadIntents() {
  delete require.cache[require.resolve(DATA_PATH)];
  return require(DATA_PATH);
}

function hashData(intents) {
  return crypto.createHash('sha1').update(JSON.stringify(intents)).digest('hex');
}

function getDataMtime() {
  try {
    return fs.statSync(DATA_PATH).mtimeMs;
  } catch {
    return 0;
  }
}

function readModelFile() {
  try {
    if (!fs.existsSync(MODEL_PATH)) return null;
    return JSON.parse(fs.readFileSync(MODEL_PATH, 'utf8'));
  } catch (error) {
    console.error('[chatbot] Không đọc được model.json:', error.message);
    return null;
  }
}

function saveModel(model) {
  fs.mkdirSync(path.dirname(MODEL_PATH), { recursive: true });
  fs.writeFileSync(MODEL_PATH, JSON.stringify(model));
}

function buildRuntime(model, dataHash) {
  const vocab = new Map();
  model.vocab.forEach((key, index) => vocab.set(key, index));
  return {
    model,
    dataHash,
    vocab,
    idf: model.idf,
    weights: model.weights,
    bias: model.bias,
    classes: model.classes,
    dimension: model.vocab.length,
    numClasses: model.classes.length,
    featureCache: new Map()
  };
}

function trainAndCache({ log = () => {}, force = false } = {}) {
  const dataMtime = getDataMtime();

  if (!force && cache && cache.dataMtime === dataMtime) {
    return cache;
  }

  const intents = loadIntents();
  const dataHash = hashData(intents);

  const existing = readModelFile();
  if (!force && existing && existing.dataHash === dataHash) {
    cache = buildRuntime(existing, dataHash);
    cache.dataMtime = dataMtime;
    return cache;
  }

  log('[chatbot] Dữ liệu huấn luyện mới hoặc chưa có mô hình -> bắt đầu train...');
  const model = trainModel(intents, {}, log);
  model.dataHash = dataHash;
  saveModel(model);
  log(`[chatbot] Đã train xong và lưu mô hình: ${path.relative(process.cwd(), MODEL_PATH)}`);
  log(`[chatbot] Độ chính xác train=${(model.metrics.trainAccuracy * 100).toFixed(1)}%, validation=${(model.metrics.validationAccuracy * 100).toFixed(1)}%`);
  cache = buildRuntime(model, dataHash);
  cache.dataMtime = dataMtime;
  return cache;
}

function initialize(options = {}) {
  return trainAndCache(options);
}

function getFeatureVector(runtime, text) {
  if (runtime.featureCache.has(text)) return runtime.featureCache.get(text);
  const sparse = vectorize(extractFeatures(text), runtime.vocab, runtime.idf);
  if (runtime.featureCache.size > 500) runtime.featureCache.clear();
  runtime.featureCache.set(text, sparse);
  return sparse;
}

function scoreText(runtime, text) {
  const sparse = getFeatureVector(runtime, text);
  const logits = new Float64Array(runtime.numClasses);
  for (let c = 0; c < runtime.numClasses; c += 1) {
    let sum = runtime.bias[c];
    const offset = c * runtime.dimension;
    for (let i = 0; i < sparse.length; i += 1) {
      sum += sparse[i][1] * runtime.weights[offset + sparse[i][0]];
    }
    logits[c] = sum;
  }
  const probs = softmax(logits);
  const ranked = Array.from(probs, (prob, index) => ({
    index,
    tag: runtime.classes[index].tag,
    confidence: prob
  })).sort((a, b) => b.confidence - a.confidence);
  return ranked;
}

function buildResult(runtime, ranked, source) {
  const top = ranked[0];
  const second = ranked[1] || { confidence: 0 };
  const margin = top.confidence - second.confidence;
  const intent = runtime.classes[top.index];

  const accepted = top.tag !== 'out_of_scope' && top.confidence >= MIN_CONFIDENCE;
  return {
    tag: accepted ? top.tag : 'fallback',
    answer: accepted ? intent.answer : FALLBACK_ANSWER,
    question: accepted ? intent.question : null,
    confidence: Number(top.confidence.toFixed(4)),
    margin: Number(margin.toFixed(4)),
    accepted,
    source,
    candidates: ranked.slice(0, 3).map((item) => ({
      tag: item.tag,
      confidence: Number(item.confidence.toFixed(4))
    }))
  };
}

/**
 * Dự đoán intent cho câu hỏi của người dùng.
 * history: [{ role: 'user' | 'bot', text }]
 */
function predict(message, history = []) {
  const runtime = trainAndCache();
  const normalized = normalize(message);
  if (!normalized) {
    return {
      tag: 'fallback',
      answer: FALLBACK_ANSWER,
      question: null,
      confidence: 0,
      margin: 0,
      accepted: false,
      source: 'trained-model',
      candidates: []
    };
  }

  let ranked = scoreText(runtime, message);
  let result = buildResult(runtime, ranked, 'trained-model');

  // Câu hỏi tiếp nối chưa đủ rõ: kết hợp với câu hỏi trước đó của người dùng
  const lastUserMessage = [...history]
    .reverse()
    .find((item) => item?.role === 'user' && typeof item.text === 'string' && item.text.trim());

  if (!result.accepted && lastUserMessage) {
    const combined = `${lastUserMessage.text} ${message}`;
    const combinedRanked = scoreText(runtime, combined);
    const combinedResult = buildResult(runtime, combinedRanked, 'trained-model+context');
    if (combinedResult.accepted && combinedResult.confidence >= result.confidence) {
      result = combinedResult;
    }
  }

  return result;
}

function getModelInfo() {
  const runtime = trainAndCache();
  return {
    algorithm: runtime.model.algorithm,
    trainedAt: runtime.model.trainedAt,
    metrics: runtime.model.metrics,
    intents: runtime.classes.length,
    minConfidence: MIN_CONFIDENCE
  };
}

module.exports = {
  initialize,
  predict,
  trainAndCache,
  getModelInfo,
  MODEL_PATH,
  DATA_PATH,
  FALLBACK_ANSWER
};
