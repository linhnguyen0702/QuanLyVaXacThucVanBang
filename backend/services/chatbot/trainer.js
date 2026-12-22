/**
 * Thuật toán phân loại ý định (intent classification) tự xây dựng:
 *   1. Trích đặc trưng unigram / bigram / trigram ký tự (xem text.js)
 *   2. Biểu diễn TF-IDF + chuẩn hóa L2
 *   3. Huấn luyện mô hình hồi quy Softmax (mạng 1 lớp) bằng
 *      gradient descent toàn lô (full-batch) với Adam + L2 regularization.
 * Toàn bộ tính toán bằng JavaScript thuần, không phụ thuộc dịch vụ AI bên ngoài.
 */

const { extractFeatures } = require('./text');

const FEATURE_WEIGHTS = { w: 1, b: 1.4, c: 0.35 };
const DEFAULT_OPTIONS = {
  minDf: 2,
  maxFeatures: 4000,
  epochs: 500,
  learningRate: 0.05,
  l2: 0.0005,
  beta1: 0.9,
  beta2: 0.999,
  epsilon: 1e-8,
  seed: 2024,
  validationRatio: 0.15
};

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function featureWeight(key) {
  return FEATURE_WEIGHTS[key[0]] || 1;
}

function buildSamples(intents) {
  const samples = [];
  intents.forEach((intent, label) => {
    intent.patterns.forEach((pattern) => {
      samples.push({ label, features: extractFeatures(pattern), text: pattern });
    });
  });
  return samples;
}

function buildVocabulary(samples, { minDf = 2, maxFeatures = 4000 } = {}) {
  const documentFrequency = new Map();
  samples.forEach((sample) => {
    sample.features.forEach((_, key) => {
      documentFrequency.set(key, (documentFrequency.get(key) || 0) + 1);
    });
  });

  const total = samples.length;
  let entries = [...documentFrequency.entries()].filter(([, df]) => df >= minDf);
  if (entries.length < 50) {
    entries = [...documentFrequency.entries()];
  }

  entries.sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  const selected = entries.slice(0, maxFeatures);

  const vocab = new Map();
  const idf = new Float64Array(selected.length);
  selected.forEach(([key, df], index) => {
    vocab.set(key, index);
    idf[index] = Math.log((1 + total) / (1 + df)) + 1;
  });

  return { vocab, idf, documentFrequency };
}

function vectorize(features, vocab, idf) {
  const pairs = [];
  let norm = 0;
  features.forEach((count, key) => {
    const index = vocab.get(key);
    if (index === undefined) return;
    const tf = 1 + Math.log(count);
    const value = tf * idf[index] * featureWeight(key);
    pairs.push([index, value]);
    norm += value * value;
  });

  if (norm > 0) {
    const invNorm = 1 / Math.sqrt(norm);
    for (let i = 0; i < pairs.length; i += 1) {
      pairs[i][1] *= invNorm;
    }
  }
  return pairs;
}

function softmax(logits) {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i += 1) {
    if (logits[i] > max) max = logits[i];
  }
  const probs = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i += 1) {
    const value = Math.exp(logits[i] - max);
    probs[i] = value;
    sum += value;
  }
  for (let i = 0; i < probs.length; i += 1) probs[i] /= sum;
  return probs;
}

function computeLogits(sparse, weights, bias, numClasses, dimension) {
  const logits = new Float64Array(numClasses);
  for (let c = 0; c < numClasses; c += 1) {
    let sum = bias[c];
    const offset = c * dimension;
    for (let i = 0; i < sparse.length; i += 1) {
      sum += sparse[i][1] * weights[offset + sparse[i][0]];
    }
    logits[c] = sum;
  }
  return logits;
}

function evaluate(vectors, labels, weights, bias, numClasses, dimension) {
  if (!vectors.length) return 0;
  let correct = 0;
  for (let i = 0; i < vectors.length; i += 1) {
    const probs = softmax(computeLogits(vectors[i], weights, bias, numClasses, dimension));
    let best = 0;
    for (let c = 1; c < numClasses; c += 1) {
      if (probs[c] > probs[best]) best = c;
    }
    if (best === labels[i]) correct += 1;
  }
  return correct / vectors.length;
}

/**
 * Huấn luyện hồi quy Softmax trên tập mẫu đã vector hóa.
 */
function trainSoftmax(vectors, labels, numClasses, dimension, options = {}, onEpoch = null) {
  const { epochs, learningRate, l2, beta1, beta2, epsilon, seed } = { ...DEFAULT_OPTIONS, ...options };
  const random = seededRandom(seed);
  const size = numClasses * dimension;

  const weights = new Float64Array(size);
  const bias = new Float64Array(numClasses);
  for (let i = 0; i < size; i += 1) {
    weights[i] = (random() * 2 - 1) * 0.01;
  }

  // Adam optimizer: first / second moment
  const mW = new Float64Array(size);
  const vW = new Float64Array(size);
  const mB = new Float64Array(numClasses);
  const vB = new Float64Array(numClasses);
  const gradW = new Float64Array(size);
  const gradB = new Float64Array(numClasses);
  const count = vectors.length || 1;

  let previousLoss = Infinity;
  let finalLoss = Infinity;
  let epochsRun = 0;

  for (let epoch = 1; epoch <= epochs; epoch += 1) {
    gradW.fill(0);
    gradB.fill(0);
    let loss = 0;

    for (let n = 0; n < vectors.length; n += 1) {
      const sparse = vectors[n];
      const probs = softmax(computeLogits(sparse, weights, bias, numClasses, dimension));
      const label = labels[n];
      loss += -Math.log(Math.max(probs[label], 1e-12));

      for (let c = 0; c < numClasses; c += 1) {
        const diff = probs[c] - (c === label ? 1 : 0);
        gradB[c] += diff;
        const offset = c * dimension;
        for (let i = 0; i < sparse.length; i += 1) {
          gradW[offset + sparse[i][0]] += diff * sparse[i][1];
        }
      }
    }

    loss /= count;
    let reg = 0;
    for (let i = 0; i < size; i += 1) {
      reg += weights[i] * weights[i];
      gradW[i] = gradW[i] / count + l2 * weights[i];
    }
    loss += 0.5 * l2 * reg;

    const biasCorrection1 = 1 - beta1 ** epoch;
    const biasCorrection2 = 1 - beta2 ** epoch;
    for (let i = 0; i < size; i += 1) {
      const gradient = gradW[i];
      mW[i] = beta1 * mW[i] + (1 - beta1) * gradient;
      vW[i] = beta2 * vW[i] + (1 - beta2) * gradient * gradient;
      const mHat = mW[i] / biasCorrection1;
      const vHat = vW[i] / biasCorrection2;
      weights[i] -= learningRate * mHat / (Math.sqrt(vHat) + epsilon);
    }
    for (let c = 0; c < numClasses; c += 1) {
      const gradient = gradB[c] / count;
      mB[c] = beta1 * mB[c] + (1 - beta1) * gradient;
      vB[c] = beta2 * vB[c] + (1 - beta2) * gradient * gradient;
      const mHat = mB[c] / biasCorrection1;
      const vHat = vB[c] / biasCorrection2;
      bias[c] -= learningRate * mHat / (Math.sqrt(vHat) + epsilon);
    }

    epochsRun = epoch;
    finalLoss = loss;
    if (onEpoch && (epoch === 1 || epoch % 100 === 0)) onEpoch(epoch, loss);

    if (!Number.isFinite(loss)) break;
    if (Math.abs(previousLoss - loss) < 1e-5 && epoch > 50) break;
    previousLoss = loss;
  }

  return { weights, bias, loss: finalLoss, epochsRun };
}

function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Train mô hình hoàn chỉnh từ dữ liệu intent.
 * Trả về object model có thể lưu JSON.
 */
function trainModel(intents, options = {}, log = () => {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const samples = buildSamples(intents);
  const numClasses = intents.length;

  // Chia tập validation theo mẫu để đánh giá khả năng tổng quát hóa
  const random = seededRandom(opts.seed + 7);
  const indices = samples.map((_, index) => index);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const perClassCount = new Map();
  samples.forEach((sample) => {
    perClassCount.set(sample.label, (perClassCount.get(sample.label) || 0) + 1);
  });
  const validationSize = Math.max(1, Math.floor(samples.length * opts.validationRatio));
  const validationSet = new Set();
  const usedPerClass = new Map();
  for (const index of indices) {
    if (validationSet.size >= validationSize) break;
    const label = samples[index].label;
    const totalOfClass = perClassCount.get(label);
    const used = usedPerClass.get(label) || 0;
    // Luôn giữ lại tối thiểu 2 mẫu mỗi lớp cho tập train
    if (totalOfClass - (used + 1) >= 2) {
      validationSet.add(index);
      usedPerClass.set(label, used + 1);
    }
  }

  const trainSamples = samples.filter((_, index) => !validationSet.has(index));
  const validationSamples = samples.filter((_, index) => validationSet.has(index));

  const { vocab, idf } = buildVocabulary(samples, opts);
  const vectorizeSamples = (list) => ({
    vectors: list.map((sample) => vectorize(sample.features, vocab, idf)),
    labels: list.map((sample) => sample.label)
  });

  const trainSet = vectorizeSamples(trainSamples);
  const validationSetVectors = vectorizeSamples(validationSamples);
  const allSet = vectorizeSamples(samples);
  const dimension = vocab.size;

  log(`Đang train mô hình: ${samples.length} mẫu, ${numClasses} intent, ${dimension} đặc trưng`);
  const holdoutModel = trainSoftmax(
    trainSet.vectors,
    trainSet.labels,
    numClasses,
    dimension,
    { ...opts, seed: opts.seed + 1 },
    (epoch, loss) => log(`  [holdout] epoch ${epoch}: loss = ${loss.toFixed(4)}`)
  );
  const validationAccuracy = evaluate(
    validationSetVectors.vectors,
    validationSetVectors.labels,
    holdoutModel.weights,
    holdoutModel.bias,
    numClasses,
    dimension
  );
  log(`  Độ chính xác trên tập validation: ${(validationAccuracy * 100).toFixed(1)}%`);

  // Train lại trên toàn bộ dữ liệu để có mô hình cuối cùng
  const finalModel = trainSoftmax(
    allSet.vectors,
    allSet.labels,
    numClasses,
    dimension,
    { ...opts, seed: opts.seed },
    (epoch, loss) => log(`  [full] epoch ${epoch}: loss = ${loss.toFixed(4)}`)
  );
  const trainAccuracy = evaluate(
    allSet.vectors,
    allSet.labels,
    finalModel.weights,
    finalModel.bias,
    numClasses,
    dimension
  );
  log(`  Độ chính xác trên tập train: ${(trainAccuracy * 100).toFixed(1)}%`);

  const vocabKeys = [...vocab.keys()];
  return {
    version: 1,
    algorithm: 'tfidf-softmax-regression',
    trainedAt: new Date().toISOString(),
    classes: intents.map((intent) => ({
      tag: intent.tag,
      question: intent.question,
      answer: intent.answer
    })),
    vocab: vocabKeys,
    idf: Array.from(idf, (value) => round(value, 4)),
    weights: Array.from(finalModel.weights, (value) => round(value, 4)),
    bias: Array.from(finalModel.bias, (value) => round(value, 4)),
    metrics: {
      samples: samples.length,
      validationSamples: validationSamples.length,
      features: dimension,
      epochs: finalModel.epochsRun,
      finalLoss: round(finalModel.loss, 4),
      trainAccuracy: round(trainAccuracy, 4),
      validationAccuracy: round(validationAccuracy, 4)
    }
  };
}

module.exports = {
  DEFAULT_OPTIONS,
  buildSamples,
  buildVocabulary,
  vectorize,
  softmax,
  trainModel
};
