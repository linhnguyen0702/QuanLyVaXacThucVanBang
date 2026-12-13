const db = require('../config/database');
const crypto = require('crypto');
const { getAddress, verifyMessage } = require('ethers');
const { getProvider, issueCertificateOnChain, isBlockchainReady } = require('../config/blockchain');
const { getPagination } = require('../utils/pagination');
const { sendCertificateEmail } = require('../utils/certificate-email');

const CERTIFICATE_CLASSIFICATIONS = ['Xuất sắc', 'Giỏi', 'Khá', 'Trung bình'];

const normalizeText = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const getUserSchoolId = async (user) => {
  if (!user || user.role !== 'school') return null;
  const [schools] = await db.query('SELECT id FROM schools WHERE user_id = ? LIMIT 1', [user.id]);
  return schools[0] ? Number(schools[0].id) : null;
};

const getClassificationForGpa = (gpa) => {
  if (gpa >= 3.6) return 'Xuất sắc';
  if (gpa >= 3.2) return 'Giỏi';
  if (gpa >= 2.5) return 'Khá';
  if (gpa >= 2.0) return 'Trung bình';
  return null;
};

const validateGpaAndClassification = (gpa, classification) => {
  if (!CERTIFICATE_CLASSIFICATIONS.includes(classification)) {
    return 'Xếp loại tốt nghiệp không hợp lệ.';
  }

  if (!gpa) return null;

  const parsedGpa = Number(gpa);
  if (!/^\d+(?:\.\d{1,2})?$/.test(gpa) || !Number.isFinite(parsedGpa) || parsedGpa < 2 || parsedGpa > 4) {
    return 'GPA phải nằm trong khoảng từ 2.00 đến 4.00 và có tối đa 2 chữ số thập phân.';
  }

  const expectedClassification = getClassificationForGpa(parsedGpa);
  if (classification !== expectedClassification) {
    return `GPA ${gpa} tương ứng với xếp loại "${expectedClassification}". Vui lòng kiểm tra lại điểm hoặc xếp loại.`;
  }

  return null;
};

// Helper to generate SHA-256 certificate hash
const generateCertificateHash = (certData) => {
  const content = `${certData.certificate_code}_${certData.student_code}_${certData.issue_date}_${certData.gpa}_${Date.now()}`;
  return '0x' + crypto.createHash('sha256').update(content).digest('hex');
};

const addBlockchainDetails = async (certificates) => {
  const provider = getProvider();
  if (!provider) {
    return certificates.map((certificate) => ({
      ...certificate,
      blockchain_confirmed: false,
      blockchain_network: null,
      blockchain_block_number: null,
      blockchain_timestamp: null,
      blockchain_explorer_url: null
    }));
  }

  let networkName = null;
  let explorerBaseUrl = null;
  try {
    const network = await provider.getNetwork();
    const chainId = network.chainId.toString();
    networkName = chainId === '11155111' ? 'Ethereum Sepolia Testnet' : network.name;
    explorerBaseUrl = chainId === '11155111' ? 'https://sepolia.etherscan.io' : null;
  } catch (error) {
    console.warn('Could not read blockchain network details:', error.message);
  }

  return Promise.all(certificates.map(async (certificate) => {
    const details = {
      ...certificate,
      blockchain_confirmed: false,
      blockchain_network: networkName,
      blockchain_block_number: null,
      blockchain_timestamp: null,
      blockchain_explorer_url: certificate.blockchain_tx_hash && explorerBaseUrl
        ? `${explorerBaseUrl}/tx/${certificate.blockchain_tx_hash}`
        : null
    };

    if (!certificate.blockchain_tx_hash || !['issued', 'revoked'].includes(certificate.status)) {
      return details;
    }

    try {
      const receipt = await provider.getTransactionReceipt(certificate.blockchain_tx_hash);
      if (!receipt || Number(receipt.status) !== 1) return details;

      const block = await provider.getBlock(receipt.blockNumber);
      if (!block) return details;

      return {
        ...details,
        blockchain_confirmed: true,
        blockchain_block_number: receipt.blockNumber,
        blockchain_timestamp: new Date(Number(block.timestamp) * 1000).toISOString()
      };
    } catch (error) {
      console.warn(`Could not read blockchain receipt for certificate ${certificate.id}:`, error.message);
      return details;
    }
  }));
};

// @desc    Get all certificates with filtering, searching & pagination
// @route   GET /api/certificates
// @access  Public / Private
exports.getCertificates = async (req, res, next) => {
  try {
    const { search, status, degree_type, school_id } = req.query;
    const { page, limit, offset } = getPagination(req.query);
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user && req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const effectiveSchoolId = userSchoolId || school_id;

    let query = `
      SELECT c.*, 
             COALESCE(registered_school.school_name, s.school_name) AS school_name,
             COALESCE(registered_school.school_code, s.school_code) AS school_code,
             s.logo_url as school_logo,
             p.program_name, p.program_code,
             st.date_of_birth AS student_date_of_birth,
             st.email AS student_email
      FROM certificates c
      LEFT JOIN schools s ON c.school_id = s.id
      LEFT JOIN students st ON c.student_id = st.id
      LEFT JOIN schools registered_school ON st.school_id = registered_school.id
      LEFT JOIN programs p ON c.program_id = p.id
      WHERE 1=1
    `;
    const params = [];

    if (search) {
      query += ` AND (c.certificate_code LIKE ? OR c.student_code LIKE ? OR c.student_name LIKE ? OR c.major LIKE ?)`;
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern, searchPattern);
    }

    if (status) {
      query += ` AND c.status = ?`;
      params.push(status);
    }

    if (degree_type) {
      query += ` AND c.degree_type = ?`;
      params.push(degree_type);
    }

    if (effectiveSchoolId) {
      query += ` AND c.school_id = ?`;
      params.push(effectiveSchoolId);
    }

    if (req.user && req.user.role === 'student') {
      query += ` AND (st.user_id = ? OR st.email = ?)`;
      params.push(req.user.id, req.user.email);
    }

    // Count total query
    const countQuery = query.replace(
      /SELECT c\.\*,\s*COALESCE\(registered_school\.school_name, s\.school_name\) AS school_name,\s*COALESCE\(registered_school\.school_code, s\.school_code\) AS school_code,\s*s\.logo_url as school_logo,\s*p\.program_name, p\.program_code,\s*st\.date_of_birth AS student_date_of_birth,\s*st\.email AS student_email/,
      'SELECT COUNT(*) as total'
    );
    const [countRows] = await db.query(countQuery, params);
    const total = countRows[0] ? countRows[0].total : 0;

    query += ` ORDER BY c.created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const [certificateRows] = await db.query(query, params);
    const certificates = await addBlockchainDetails(certificateRows);

    res.json({
      success: true,
      total,
      page,
      limit,
      certificates
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get certificate details by ID or Code
// @route   GET /api/certificates/:id
// @access  Public
exports.getCertificateById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `SELECT c.*, 
              COALESCE(registered_school.school_name, s.school_name) AS school_name,
              COALESCE(registered_school.school_code, s.school_code) AS school_code,
              s.school_name AS issuing_school_name,
              s.website, s.logo_url as school_logo, s.wallet_address as school_wallet,
              p.program_name, p.program_code, p.education_system,
              st.date_of_birth, st.id_number, st.gender, st.place_of_birth,
              st.email AS student_email
       FROM certificates c
       LEFT JOIN schools s ON c.school_id = s.id
       LEFT JOIN programs p ON c.program_id = p.id
       LEFT JOIN students st ON c.student_id = st.id
       LEFT JOIN schools registered_school ON st.school_id = registered_school.id
       WHERE c.id = ? OR c.certificate_code = ? OR c.certificate_hash = ?`,
      [id, id, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin văn bằng.' });
    }

    res.json({
      success: true,
      certificate: rows[0]
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create / Issue a new certificate
// @route   POST /api/certificates
// @access  Private (Admin, School, Officer)
exports.createCertificate = async (req, res, next) => {
  try {
    const {
      certificate_code,
      student_id,
      school_id,
      program_id,
      student_code,
      student_name,
      major,
      degree_type,
      education_mode,
      gpa,
      classification,
      issue_date,
      decision_number,
      certificate_hash,
      blockchain_tx_hash,
      blockchain_certificate_id,
      ipfs_hash,
      pdf_url,
      status
    } = req.body;

    const trimmedCertCode = certificate_code ? String(certificate_code).trim() : '';
    const trimmedStudentCode = student_code ? String(student_code).trim() : '';
    const trimmedStudentName = student_name ? String(student_name).trim() : '';
    const trimmedMajor = major ? String(major).trim() : '';
    const trimmedDecision = decision_number ? String(decision_number).trim() : '';
    const cleanIssueDate = issue_date ? (typeof issue_date === 'string' && issue_date.includes('T') ? issue_date.split('T')[0] : String(issue_date).trim()) : '';
    const cleanGpa = gpa === undefined || gpa === null ? '' : String(gpa).trim();
    const finalClassification = classification || 'Giỏi';

    if (!trimmedCertCode || !trimmedStudentCode || !trimmedStudentName || !trimmedMajor || !cleanIssueDate || !trimmedDecision) {
      return res.status(400).json({ 
        success: false, 
        message: 'Vui lòng điền đầy đủ số hiệu văn bằng, MSSV, họ tên, ngành đào tạo, ngày cấp và số quyết định.'
      });
    }

    const academicValidationError = validateGpaAndClassification(cleanGpa, finalClassification);
    if (academicValidationError) {
      return res.status(400).json({ success: false, message: academicValidationError });
    }

    // 1. Kiểm tra không cho tạo trùng số hiệu văn bằng
    const [existingCode] = await db.query(
      'SELECT id FROM certificates WHERE certificate_code = ?',
      [trimmedCertCode]
    );
    if (existingCode.length > 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Số hiệu văn bằng đã tồn tại trên hệ thống, vui lòng kiểm tra lại!' 
      });
    }

    // 2. Ràng buộc: Kiểm tra không cho tạo trùng mã sinh viên (sinh viên đã có văn bằng chưa thu hồi)
    const [existingStudentCert] = await db.query(
      'SELECT id, certificate_code FROM certificates WHERE student_code = ? AND status != "revoked"',
      [trimmedStudentCode]
    );
    if (existingStudentCert.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Sinh viên có mã số ${trimmedStudentCode} đã có văn bằng trên hệ thống (Số hiệu: ${existingStudentCert[0].certificate_code}), không thể tạo trùng!`
      });
    }

    // 3. Ràng buộc: Kiểm tra mã sinh viên phải tồn tại trong bảng students
    const [studentRows] = await db.query(
      'SELECT * FROM students WHERE student_code = ?',
      [trimmedStudentCode]
    );
    if (studentRows.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: `Không tìm thấy sinh viên có mã "${trimmedStudentCode}" trên hệ thống, vui lòng kiểm tra lại!` 
      });
    }

    const validStudent = studentRows[0];
    if (validStudent.graduation_status === 'suspended') {
      return res.status(400).json({
        success: false,
        message: 'Sinh viên đang tạm dừng học tập nên không đủ điều kiện cấp văn bằng.'
      });
    }

    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    if (req.user.role === 'school' && Number(validStudent.school_id) !== userSchoolId) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể cấp văn bằng cho sinh viên thuộc trường đang quản lý.' });
    }
    const certificateSchoolId = Number(validStudent.school_id);
    if (school_id && Number(school_id) !== certificateSchoolId) {
      return res.status(400).json({
        success: false,
        message: 'Trường cấp bằng phải khớp với trường trong hồ sơ sinh viên.'
      });
    }
    if (!program_id) {
      return res.status(400).json({ success: false, message: 'Sinh viên phải được gán chương trình đào tạo trước khi cấp văn bằng.' });
    }
    const [programRows] = await db.query(
      'SELECT id, school_id, program_name FROM programs WHERE id = ? LIMIT 1',
      [program_id]
    );
    if (!programRows.length || Number(programRows[0].school_id) !== certificateSchoolId) {
      return res.status(400).json({ success: false, message: 'Chương trình đào tạo không thuộc trường của sinh viên.' });
    }
    if (!validStudent.program_id || Number(validStudent.program_id) !== Number(program_id)) {
      return res.status(400).json({ success: false, message: 'Chương trình cấp bằng không khớp với chương trình của sinh viên.' });
    }

    // 4. Ràng buộc: Đúng mã đúng tên mới cho tạo (so sánh họ tên nhập vào với họ tên gốc trong hồ sơ)
    const normalizeStr = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalizeStr(trimmedStudentName) !== normalizeStr(validStudent.full_name)) {
      return res.status(400).json({
        success: false,
        message: `Họ tên sinh viên "${trimmedStudentName}" không khớp với Mã sinh viên "${trimmedStudentCode}" (Hồ sơ gốc: ${validStudent.full_name}). Vui lòng nhập đúng họ tên sinh viên!`
      });
    }

    const registeredMajor = validStudent.department || '';
    const programMajor = programRows[0].program_name || '';
    if (normalizeText(registeredMajor) !== normalizeText(programMajor)) {
      return res.status(400).json({
        success: false,
        message: `Ngành trong hồ sơ sinh viên "${registeredMajor}" không khớp với chương trình "${programMajor}".`
      });
    }
    if (normalizeText(trimmedMajor) !== normalizeText(registeredMajor)) {
      return res.status(400).json({
        success: false,
        message: `Ngành đào tạo "${trimmedMajor}" không khớp với hồ sơ sinh viên ${trimmedStudentCode} (Ngành đã đăng ký: "${registeredMajor}").`
      });
    }

    // Mặc định tạo mới chưa đẩy luôn lên Blockchain (status = 'pending')
    const finalStatus = status || 'pending';

    // Auto calculate hash if not supplied
    const finalHash = certificate_hash || generateCertificateHash({
      certificate_code: trimmedCertCode, 
      student_code: validStudent.student_code, 
      issue_date: cleanIssueDate, 
      gpa: cleanGpa || '3.50'
    });

    const finalQrCode = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(finalHash)}`;

    const [result] = await db.query(
      `INSERT INTO certificates 
       (certificate_code, student_id, school_id, program_id, student_code, student_name, major, degree_type, education_mode, gpa, classification, issue_date, decision_number, certificate_hash, blockchain_tx_hash, blockchain_certificate_id, ipfs_hash, qr_code_url, pdf_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        trimmedCertCode,
        validStudent.id,
        certificateSchoolId,
        program_id,
        validStudent.student_code,
        validStudent.full_name,
        trimmedMajor,
        degree_type || 'Đại học',
        education_mode || 'Chính quy',
        cleanGpa || null,
        finalClassification,
        cleanIssueDate,
        trimmedDecision,
        finalHash,
        blockchain_tx_hash || null,
        blockchain_certificate_id || null,
        ipfs_hash || null,
        finalQrCode,
        pdf_url || null,
        finalStatus
      ]
    );

    // Update school & program counts
    await db.query('UPDATE schools SET certificate_count = certificate_count + 1 WHERE id = ?', [certificateSchoolId]);
    if (program_id) {
      await db.query('UPDATE programs SET issued_count = issued_count + 1 WHERE id = ?', [program_id]);
    }

    // Record audit log
    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'CREATE_CERTIFICATE', 'certificates', ?, ?, ?)`,
        [req.user.id, result.insertId, `Tạo phôi văn bằng ${trimmedCertCode} cho sinh viên ${validStudent.full_name}`, req.ip]
      );
    }

    const [newCert] = await db.query('SELECT * FROM certificates WHERE id = ?', [result.insertId]);
    const emailNotificationSent = await sendCertificateEmail({
      email: validStudent.email,
      studentName: validStudent.full_name,
      certificate: newCert[0],
      status: 'pending'
    });

    res.status(201).json({
      success: true,
      message: 'Tạo văn bằng thành công! Văn bằng ở trạng thái Chờ xác thực tại trang Xác thực.',
      certificate: newCert[0],
      emailNotificationSent
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Số hiệu văn bằng hoặc Mã hash đã tồn tại trên hệ thống.' });
    }
    next(error);
  }
};

// @desc    Update certificate details
// @route   PUT /api/certificates/:id
// @access  Private (Admin, School, Officer)
exports.updateCertificate = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      certificate_code,
      student_code,
      student_name,
      major,
      degree_type,
      education_mode,
      gpa,
      classification,
      issue_date,
      decision_number,
      blockchain_tx_hash,
      status,
      revoke_reason,
      approvalNonce,
      approvalSignature
    } = req.body;

    const [existing] = await db.query('SELECT * FROM certificates WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin văn bằng.' });
    }

    const currentCert = existing[0];
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    if (userSchoolId && Number(currentCert.school_id) !== userSchoolId) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể quản lý văn bằng của trường đang quản lý.' });
    }

    // Ràng buộc: Nếu văn bằng đã được đẩy lên Blockchain (status = 'issued' hoặc có blockchain_tx_hash)
    // thì KHÔNG cho chỉnh sửa nữa!
    const isAlreadyOnBlockchain = currentCert.status === 'issued' || Boolean(currentCert.blockchain_tx_hash);
    const isApprovingFlow = currentCert.status === 'pending' && status === 'issued';

    if (isAlreadyOnBlockchain && !isApprovingFlow) {
      return res.status(400).json({
        success: false,
        message: 'Văn bằng đã được xác thực trên Blockchain, không thể chỉnh sửa thông tin!'
      });
    }

    // Nếu đây là luồng phê duyệt từ SchoolVerifyCertificates (pending -> issued)
    if (isApprovingFlow) {
      if (!req.user?.wallet_address || !/^[0-9a-f]{32}$/i.test(approvalNonce || '') || !approvalSignature) {
        return res.status(400).json({
          success: false,
          message: 'Thiếu chữ ký xác nhận phê duyệt từ ví MetaMask đã liên kết.'
        });
      }

      let linkedWallet;
      try {
        linkedWallet = getAddress(req.user.wallet_address);
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: 'Địa chỉ ví liên kết với tài khoản không hợp lệ.'
        });
      }

      const approvalMessage = [
        'Xác nhận phê duyệt văn bằng điện tử',
        `Mã văn bằng: ${currentCert.certificate_code}`,
        `ID văn bằng: ${currentCert.id}`,
        `Ví phê duyệt: ${linkedWallet}`,
        `Nonce: ${approvalNonce}`,
        'Network: Ethereum Sepolia'
      ].join('\n');

      let recoveredWallet;
      try {
        recoveredWallet = verifyMessage(approvalMessage, approvalSignature);
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: 'Chữ ký MetaMask không hợp lệ hoặc không thể xác minh.'
        });
      }
      if (recoveredWallet.toLowerCase() !== linkedWallet.toLowerCase()) {
        return res.status(403).json({
          success: false,
          message: 'Chữ ký không thuộc ví đã liên kết với tài khoản đang đăng nhập.'
        });
      }

      const [studentRows] = await db.query(
        `SELECT st.student_code, st.full_name, st.email, st.department, st.school_id,
                st.program_id, st.graduation_status, p.program_name
         FROM students st
         LEFT JOIN programs p ON p.id = st.program_id
         WHERE st.id = ?`,
        [currentCert.student_id]
      );
      if (studentRows.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Không tìm thấy hồ sơ sinh viên của văn bằng này.'
        });
      }
      if (studentRows[0].graduation_status === 'suspended') {
        return res.status(400).json({
          success: false,
          message: 'Sinh viên đang tạm dừng học tập nên không đủ điều kiện cấp văn bằng.'
        });
      }

      const student = studentRows[0];
      const mismatchedFields = [];
      if (normalizeText(currentCert.student_code) !== normalizeText(student.student_code)) {
        mismatchedFields.push('MSSV');
      }
      if (normalizeText(currentCert.student_name) !== normalizeText(student.full_name)) {
        mismatchedFields.push('họ tên');
      }
      if (normalizeText(currentCert.major) !== normalizeText(student.department)) {
        mismatchedFields.push('ngành đào tạo');
      }
      if (!student.program_name || normalizeText(student.department) !== normalizeText(student.program_name)) {
        mismatchedFields.push('ngành của chương trình');
      }
      if (Number(currentCert.school_id) !== Number(student.school_id)) {
        mismatchedFields.push('trường đào tạo');
      }
      if (!student.program_id || Number(currentCert.program_id) !== Number(student.program_id)) {
        mismatchedFields.push('chương trình đào tạo');
      }
      if (mismatchedFields.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Thông tin văn bằng không khớp với hồ sơ sinh viên ở mục ${mismatchedFields.join(', ')}. Vui lòng sửa văn bằng cho khớp trước khi phê duyệt.`
        });
      }

      let finalTxHash = blockchain_tx_hash || null;
      let finalBlockNumber = null;
      let finalBlockchainCertId = currentCert.blockchain_certificate_id || null;
      let blockchainError = null;

      // ── Gọi Smart Contract Ethereum Sepolia thật ──────────────────────────
      if (isBlockchainReady()) {
        try {
          // Lấy thông tin trường để điền vào contract
          const [schoolRows] = await db.query('SELECT school_name FROM schools WHERE id = ?', [currentCert.school_id]);
          const universityName = schoolRows.length > 0 ? schoolRows[0].school_name : 'Truong Dai hoc';

          const onChainResult = await issueCertificateOnChain({
            certificateCode: currentCert.certificate_code,
            studentName: currentCert.student_name,
            studentId: currentCert.student_code,
            university: universityName,
            major: currentCert.major || '',
            degreeType: currentCert.degree_type || 'Dai hoc',
            issueDate: currentCert.issue_date,
            certificateHash: currentCert.certificate_hash
          });

          finalTxHash = onChainResult.txHash;
          finalBlockNumber = onChainResult.blockNumber;
          finalBlockchainCertId = onChainResult.blockchainCertificateId;

          console.log(`Cert ${currentCert.certificate_code} issued on-chain. TxHash: ${finalTxHash}`);
        } catch (chainErr) {
          blockchainError = chainErr.message;
          console.error('Blockchain issuance failed:', chainErr.message);
        }
      } else {
        console.warn('Blockchain not ready — approving certificate in DB only (off-chain mode).');
      }

      await db.query(
        `UPDATE certificates c
         INNER JOIN students st ON st.id = c.student_id
         SET c.status = 'issued',
             c.blockchain_tx_hash = COALESCE(?, c.blockchain_tx_hash),
             c.blockchain_certificate_id = COALESCE(?, c.blockchain_certificate_id),
             c.qr_code_url = ?,
             st.graduation_status = 'issued'
         WHERE c.id = ?`,
        [
          finalTxHash,
          finalBlockchainCertId,
          `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(currentCert.certificate_hash)}`,
          id
        ]
      );

      // Ghi audit log cho sự kiện phê duyệt blockchain
      if (req.user) {
        await db.query(
          `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
           VALUES (?, 'BLOCKCHAIN_ISSUE', 'certificates', ?, ?, ?)`,
          [
            req.user.id,
            id,
            finalTxHash
              ? 'Da phe duyet va ghi len Blockchain Sepolia. TxHash: ' + finalTxHash
              : 'Da phe duyet (off-chain). ' + (blockchainError ? 'Loi blockchain: ' + blockchainError : ''),
            req.ip
          ]
        );
      }

      const [updated] = await db.query('SELECT * FROM certificates WHERE id = ?', [id]);
      const emailNotificationSent = await sendCertificateEmail({
        email: student.email,
        studentName: student.full_name,
        certificate: updated[0],
        status: 'issued'
      });
      return res.json({
        success: true,
        message: finalTxHash
          ? 'Xac thuc van bang len Blockchain Sepolia thanh cong! TxHash: ' + finalTxHash
          : 'Da phe duyet van bang (luu DB). Blockchain tam thoi khong kha dung.',
        certificate: updated[0],
        emailNotificationSent,
        blockchain: finalTxHash ? {
          txHash: finalTxHash,
          blockNumber: finalBlockNumber,
          blockchainCertificateId: finalBlockchainCertId,
          network: 'Sepolia Testnet',
          explorerUrl: 'https://sepolia.etherscan.io/tx/' + finalTxHash
        } : null,
        blockchainError: blockchainError || undefined
      });
    }

    // Xử lý luồng chỉnh sửa thông tin văn bằng thông thường:
    let finalCertCode = currentCert.certificate_code;
    if (certificate_code !== undefined && String(certificate_code).trim() !== '') {
      const trimmedCertCode = String(certificate_code).trim();
      if (trimmedCertCode !== currentCert.certificate_code) {
        // Kiểm tra trùng số hiệu với văn bằng khác
        const [dupCode] = await db.query(
          'SELECT id FROM certificates WHERE certificate_code = ? AND id != ?',
          [trimmedCertCode, id]
        );
        if (dupCode.length > 0) {
          return res.status(400).json({
            success: false,
            message: `Số hiệu văn bằng "${trimmedCertCode}" đã tồn tại trên hệ thống, vui lòng kiểm tra lại!`
          });
        }
        finalCertCode = trimmedCertCode;
      }
    }

    let finalStudentId = currentCert.student_id;
    let finalStudentCode = currentCert.student_code;
    let finalStudentName = currentCert.student_name;

    const targetStudentCode = student_code !== undefined ? String(student_code).trim() : currentCert.student_code;
    const targetStudentName = student_name !== undefined ? String(student_name).trim() : currentCert.student_name;

    if (targetStudentCode !== currentCert.student_code) {
      const [dupStudent] = await db.query(
        'SELECT id, certificate_code FROM certificates WHERE student_code = ? AND id != ? AND status != "revoked"',
        [targetStudentCode, id]
      );
      if (dupStudent.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Sinh viên có mã số "${targetStudentCode}" đã có văn bằng khác trên hệ thống (Số hiệu: ${dupStudent[0].certificate_code}), không thể cập nhật trùng!`
        });
      }
    }

    const [studentRows] = await db.query(
      'SELECT * FROM students WHERE student_code = ?',
      [targetStudentCode]
    );
    if (studentRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: `Không tìm thấy sinh viên có mã "${targetStudentCode}" trên hệ thống!`
      });
    }

    const validStudent = studentRows[0];
    if (userSchoolId && Number(validStudent.school_id) !== userSchoolId) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể liên kết văn bằng với sinh viên thuộc trường đang quản lý.' });
    }
    if (validStudent.graduation_status === 'suspended') {
      return res.status(400).json({
        success: false,
        message: 'Sinh viên đang tạm dừng học tập nên không đủ điều kiện cấp văn bằng.'
      });
    }

    finalStudentId = validStudent.id;
    finalStudentCode = validStudent.student_code;

    if (targetStudentName && normalizeText(targetStudentName) !== normalizeText(validStudent.full_name)) {
      return res.status(400).json({
        success: false,
        message: `Họ tên sinh viên "${targetStudentName}" không khớp với Mã sinh viên "${targetStudentCode}" (Hồ sơ gốc: ${validStudent.full_name}). Vui lòng nhập đúng họ tên sinh viên!`
      });
    }
    finalStudentName = validStudent.full_name;

    const finalMajor = major !== undefined ? String(major).trim() : currentCert.major;
    const finalProgramId = validStudent.program_id;
    const finalDegreeType = degree_type !== undefined ? degree_type : currentCert.degree_type;
    const finalEducationMode = education_mode !== undefined ? education_mode : currentCert.education_mode;
    const finalGpaValue = gpa !== undefined
      ? (gpa === null ? '' : String(gpa).trim())
      : String(currentCert.gpa || '').trim();
    const finalClassification = classification !== undefined ? classification : (currentCert.classification || 'Giỏi');
    const finalIssueDate = issue_date !== undefined ? (typeof issue_date === 'string' && issue_date.includes('T') ? issue_date.split('T')[0] : String(issue_date).trim()) : currentCert.issue_date;
    const finalDecisionNumber = decision_number !== undefined ? String(decision_number).trim() : currentCert.decision_number;

    if (!finalProgramId) {
      return res.status(400).json({ success: false, message: 'Sinh viên phải được gán chương trình đào tạo trước khi cập nhật văn bằng.' });
    }
    const [programRows] = await db.query(
      'SELECT id, school_id, program_name FROM programs WHERE id = ? LIMIT 1',
      [finalProgramId]
    );
    if (!programRows.length || Number(programRows[0].school_id) !== Number(validStudent.school_id)) {
      return res.status(400).json({ success: false, message: 'Chương trình đào tạo không thuộc trường của sinh viên.' });
    }
    if (normalizeText(validStudent.department) !== normalizeText(programRows[0].program_name)) {
      return res.status(400).json({
        success: false,
        message: `Ngành trong hồ sơ sinh viên "${validStudent.department || ''}" không khớp với chương trình "${programRows[0].program_name}".`
      });
    }
    if (normalizeText(finalMajor) !== normalizeText(validStudent.department)) {
      return res.status(400).json({
        success: false,
        message: `Ngành đào tạo "${finalMajor}" không khớp với hồ sơ sinh viên ${targetStudentCode} (Ngành đã đăng ký: "${validStudent.department || ''}").`
      });
    }

    const academicValidationError = validateGpaAndClassification(finalGpaValue, finalClassification);
    if (academicValidationError) {
      return res.status(400).json({ success: false, message: academicValidationError });
    }

    const finalGpa = finalGpaValue || null;

    // Tái tạo lại hash văn bằng và mã QR tương ứng nếu có thông tin cốt lõi thay đổi
    const finalHash = generateCertificateHash({
      certificate_code: finalCertCode,
      student_code: finalStudentCode,
      issue_date: finalIssueDate,
      gpa: finalGpa || '3.50'
    });
    const finalQrCode = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(finalHash)}`;

    await db.query(
      `UPDATE certificates
       SET certificate_code = ?,
           student_id = ?,
           school_id = COALESCE(?, school_id),
           program_id = ?,
           student_code = ?,
           student_name = ?,
           major = ?,
           degree_type = ?,
           education_mode = ?,
           gpa = ?,
           classification = ?,
           issue_date = ?,
           decision_number = ?,
           certificate_hash = ?,
           qr_code_url = ?,
           status = COALESCE(?, status),
           revoke_reason = COALESCE(?, revoke_reason)
       WHERE id = ?`,
      [
        finalCertCode,
        finalStudentId,
        validStudent.school_id || null,
        finalProgramId,
        finalStudentCode,
        finalStudentName,
        finalMajor,
        finalDegreeType,
        finalEducationMode,
        finalGpa,
        finalClassification,
        finalIssueDate,
        finalDecisionNumber,
        finalHash,
        finalQrCode,
        status,
        revoke_reason,
        id
      ]
    );

    // Ghi audit log
    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'UPDATE_CERTIFICATE', 'certificates', ?, ?, ?)`,
        [req.user.id, id, `Cập nhật văn bằng ${finalCertCode} của sinh viên ${finalStudentName}`, req.ip]
      );
    }

    const [updated] = await db.query('SELECT * FROM certificates WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'Cập nhật thông tin văn bằng thành công.',
      certificate: updated[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Số hiệu văn bằng hoặc Mã hash đã tồn tại trên hệ thống.' });
    }
    next(error);
  }
};

// @desc    Revoke certificate
// @route   PUT /api/certificates/:id/revoke
// @access  Private (Admin, School)
exports.revokeCertificate = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp lý do thu hồi văn bằng.' });
    }

    const [cert] = await db.query('SELECT * FROM certificates WHERE id = ?', [id]);
    if (cert.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin văn bằng.' });
    }

    if (cert[0].status === 'revoked') {
      return res.status(400).json({ success: false, message: 'Văn bằng này đã ở trạng thái thu hồi.' });
    }

    await db.query(
      `UPDATE certificates SET status = 'revoked', revoke_reason = ? WHERE id = ?`,
      [reason.trim(), id]
    );

    // Record audit log
    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'REVOKE_CERTIFICATE', 'certificates', ?, ?, ?)`,
        [req.user.id, id, `Thu hồi văn bằng ${cert[0].certificate_code} với lý do: ${reason.trim()}`, req.ip]
      );
    }

    res.json({
      success: true,
      message: 'Thu hồi văn bằng thành công.'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete certificate
// @route   DELETE /api/certificates/:id
// @access  Private (Admin, School, Officer)
exports.deleteCertificate = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [cert] = await db.query('SELECT * FROM certificates WHERE id = ?', [id]);
    if (cert.length === 0) {
      return res.status(404).json({ success: false, message: 'Văn bằng không tồn tại.' });
    }

    // Nếu văn bằng đã được đẩy lên Blockchain thì không cho xóa trực tiếp, chỉ cho thu hồi
    if (cert[0].status === 'issued' || Boolean(cert[0].blockchain_tx_hash)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Văn bằng đã được xác thực trên Blockchain, không thể xóa trực tiếp. Vui lòng sử dụng tính năng thu hồi văn bằng.' 
      });
    }

    await db.query('DELETE FROM certificates WHERE id = ?', [id]);

    // Record audit log
    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'DELETE_CERTIFICATE', 'certificates', ?, ?, ?)`,
        [req.user.id, id, `Xóa phôi văn bằng chưa xác thực ${cert[0].certificate_code}`, req.ip]
      );
    }

    res.json({
      success: true,
      message: 'Xóa văn bằng khỏi hệ thống thành công.'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get certificate summary stats
// @route   GET /api/certificates/stats/summary
// @access  Public / Private
exports.getStatsSummary = async (req, res, next) => {
  try {
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user?.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const [certStats] = await db.query(`
      SELECT 
        COUNT(*) as total_certificates,
        SUM(CASE WHEN status = 'issued' THEN 1 ELSE 0 END) as total_issued,
        SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) as total_revoked,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as total_pending,
        COUNT(DISTINCT CASE
          WHEN blockchain_tx_hash IS NOT NULL AND blockchain_tx_hash <> ''
          THEN blockchain_tx_hash
        END) as total_blockchain_transactions
      FROM certificates
      ${userSchoolId ? 'WHERE school_id = ?' : ''}
    `, userSchoolId ? [userSchoolId] : []);

    const [schoolStats] = await db.query(
      `SELECT COUNT(*) as total_schools FROM schools ${userSchoolId ? 'WHERE id = ?' : ''}`,
      userSchoolId ? [userSchoolId] : []
    );
    const [studentStats] = await db.query(
      `SELECT COUNT(*) as total_students FROM students ${userSchoolId ? 'WHERE school_id = ?' : ''}`,
      userSchoolId ? [userSchoolId] : []
    );
    const [verifyStats] = await db.query(`
      SELECT
        COUNT(*) as total_verifications,
        COALESCE(SUM(CASE WHEN verification_result = TRUE THEN 1 ELSE 0 END), 0) as successful_verifications
      FROM verification_logs vl
      INNER JOIN certificates c ON c.id = vl.certificate_id
      ${userSchoolId ? 'WHERE c.school_id = ?' : ''}
    `, userSchoolId ? [userSchoolId] : []);
    const totalVerifications = Number(verifyStats[0].total_verifications) || 0;
    const successfulVerifications = Number(verifyStats[0].successful_verifications) || 0;

    res.json({
      success: true,
      stats: {
        totalCertificates: Number(certStats[0].total_certificates) || 0,
        totalIssued: Number(certStats[0].total_issued) || 0,
        totalRevoked: Number(certStats[0].total_revoked) || 0,
        totalPending: Number(certStats[0].total_pending) || 0,
        totalBlockchainTransactions: Number(certStats[0].total_blockchain_transactions) || 0,
        totalSchools: Number(schoolStats[0].total_schools) || 0,
        totalStudents: Number(studentStats[0].total_students) || 0,
        totalVerifications,
        successfulVerifications,
        verificationSuccessRate: totalVerifications
          ? Number(((successfulVerifications / totalVerifications) * 100).toFixed(2))
          : 0
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get monthly certificate issuance counts for the dashboard
// @route   GET /api/certificates/stats/issuance-trend
// @access  Private (Admin, School, Officer)
exports.getIssuanceTrend = async (req, res, next) => {
  try {
    const schoolScope = req.user.role === 'school'
      ? 'AND c.school_id IN (SELECT id FROM schools WHERE user_id = ?)'
      : '';
    const params = req.user.role === 'school' ? [req.user.id] : [];
    const [rows] = await db.query(
      `SELECT DATE_FORMAT(c.issue_date, '%Y-%m') AS month,
              COUNT(*) AS count
       FROM certificates c
       WHERE c.status = 'issued'
         AND c.issue_date >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01')
         AND c.issue_date < DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')
         ${schoolScope}
       GROUP BY DATE_FORMAT(c.issue_date, '%Y-%m')
       ORDER BY month ASC`,
      params
    );

    res.json({
      success: true,
      months: rows.map((row) => ({
        month: row.month,
        count: Number(row.count) || 0
      }))
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get school dashboard statistics and certificate distributions
// @route   GET /api/certificates/stats/dashboard
// @access  Private (Admin, School, Officer)
exports.getDashboardStats = async (req, res, next) => {
  try {
    const schoolScope = req.user.role === 'school'
      ? 'AND c.school_id IN (SELECT id FROM schools WHERE user_id = ?)'
      : '';
    const certificateParams = req.user.role === 'school' ? [req.user.id] : [];
    const verificationScope = req.user.role === 'school'
      ? 'AND c.school_id IN (SELECT id FROM schools WHERE user_id = ?)'
      : '';
    const verificationParams = req.user.role === 'school' ? [req.user.id] : [];

    const [[summaryRows], [verificationRows], [majorRows], [degreeRows]] = await Promise.all([
      db.query(
        `SELECT
           COALESCE(SUM(CASE WHEN c.status = 'issued' THEN 1 ELSE 0 END), 0) AS total_issued,
           COUNT(DISTINCT CASE
             WHEN c.status = 'issued' AND c.blockchain_tx_hash IS NOT NULL AND c.blockchain_tx_hash <> ''
             THEN c.blockchain_tx_hash
           END) AS blockchain_transactions,
           COUNT(DISTINCT CASE WHEN c.status = 'issued' THEN c.student_id END) AS students_with_issued
         FROM certificates c
         WHERE 1=1 ${schoolScope}`,
        certificateParams
      ),
      db.query(
        `SELECT
           COUNT(vl.id) AS total_verifications,
           COALESCE(SUM(CASE WHEN vl.verification_result = TRUE THEN 1 ELSE 0 END), 0) AS successful_verifications
         FROM verification_logs vl
         INNER JOIN certificates c ON c.id = vl.certificate_id
         WHERE 1=1 ${verificationScope}`,
        verificationParams
      ),
      db.query(
        `SELECT c.major, COUNT(*) AS count
         FROM certificates c
         WHERE c.status = 'issued' ${schoolScope}
         GROUP BY c.major
         ORDER BY count DESC, c.major ASC`,
        certificateParams
      ),
      db.query(
        `SELECT c.degree_type, COUNT(*) AS count
         FROM certificates c
         WHERE c.status = 'issued' ${schoolScope}
         GROUP BY c.degree_type
         ORDER BY count DESC, c.degree_type ASC`,
        certificateParams
      )
    ]);

    const summary = summaryRows[0] || {};
    const verification = verificationRows[0] || {};
    const totalIssued = Number(summary.total_issued) || 0;
    const totalVerifications = Number(verification.total_verifications) || 0;
    const successfulVerifications = Number(verification.successful_verifications) || 0;

    res.json({
      success: true,
      stats: {
        totalIssued,
        blockchainTransactions: Number(summary.blockchain_transactions) || 0,
        studentsWithIssued: Number(summary.students_with_issued) || 0,
        totalVerifications,
        successfulVerifications,
        verificationSuccessRate: totalVerifications
          ? Number(((successfulVerifications / totalVerifications) * 100).toFixed(2))
          : 0
      },
      majors: majorRows.map((row) => ({
        name: row.major || 'Chưa phân loại',
        count: Number(row.count) || 0
      })),
      degreeTypes: degreeRows.map((row) => ({
        name: row.degree_type || 'Chưa phân loại',
        count: Number(row.count) || 0
      }))
    });
  } catch (error) {
    next(error);
  }
};
