/**
 * Tiền xử lý văn bản tiếng Việt cho chatbot.
 * - Chuẩn hóa: chữ thường, bỏ dấu, đ -> d, bỏ ký tự đặc biệt.
 * - Tách từ và loại bỏ một số từ dừng không mang nghĩa.
 */

const STOP_WORDS = new Set([
  'la', 'va', 'cua', 'cho', 'o', 'a', 'nha', 'nhe', 'vay', 'thi', 'ma',
  'mot', 'nhung', 'cac', 'khi', 'de', 'voi', 'trong', 'tren', 'hay',
  'hoac', 'nhu', 'the', 'nhi', 'rat', 'cung', 'da', 'dang', 'se', 'bi',
  'tu', 'den', 'toi', 'minh', 'ban', 'giup', 'hoi', 'muon', 'oi', 'ah',
  'uh', 'um', 'nhung', 'nhi', 'sao', 'vay'
]);

function stripDiacritics(value) {
  return Array.from(String(value).normalize('NFD'))
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code < 0x0300 || code > 0x036f;
    })
    .join('');
}

function normalize(value) {
  return stripDiacritics(String(value || '').toLowerCase())
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value) {
  return normalize(value)
    .split(' ')
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

function charTrigrams(token) {
  const grams = [];
  if (token.length < 4) return grams;
  const padded = `_${token}_`;
  for (let i = 0; i < padded.length - 2; i += 1) {
    grams.push(padded.slice(i, i + 3));
  }
  return grams;
}

/**
 * Trích xuất đặc trưng từ câu:
 * - unigram (từ đơn)
 * - bigram (cặp từ liền kề)
 * - trigram ký tự (chịu lỗi gõ sai / biến thể)
 * Trả về Map<feature, count>.
 */
function extractFeatures(text) {
  const tokens = tokenize(text);
  const features = new Map();
  const add = (key, amount = 1) => {
    features.set(key, (features.get(key) || 0) + amount);
  };

  tokens.forEach((token, index) => {
    add(`w:${token}`);
    if (index < tokens.length - 1) {
      add(`b:${token}_${tokens[index + 1]}`);
    }
    charTrigrams(token).forEach((gram) => add(`c:${gram}`));
  });

  return features;
}

module.exports = {
  normalize,
  tokenize,
  extractFeatures
};
