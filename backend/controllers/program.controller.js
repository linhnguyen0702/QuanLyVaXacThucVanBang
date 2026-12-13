const db = require('../config/database');
const { getPagination } = require('../utils/pagination');

const getUserSchoolId = async (user) => {
  if (!user || user.role !== 'school') return null;
  const [schools] = await db.query('SELECT id FROM schools WHERE user_id = ? LIMIT 1', [user.id]);
  return schools[0] ? Number(schools[0].id) : null;
};

const getProgramSchoolId = async (req, res) => {
  const schoolId = req.user.role === 'school'
    ? await getUserSchoolId(req.user)
    : Number(req.body.school_id);

  if (!schoolId) {
    res.status(req.user.role === 'school' ? 403 : 400).json({
      success: false,
      message: req.user.role === 'school'
        ? 'Tài khoản chưa được liên kết với trường học.'
        : 'Vui lòng chọn trường cho chương trình đào tạo.'
    });
    return null;
  }

  const [schools] = await db.query('SELECT id FROM schools WHERE id = ? LIMIT 1', [schoolId]);
  if (!schools.length) {
    res.status(400).json({ success: false, message: 'Trường học không tồn tại.' });
    return null;
  }
  return schoolId;
};

// @desc    Get all training programs
// @route   GET /api/programs
// @access  Public / Private (School-scoped when authenticated)
exports.getPrograms = async (req, res, next) => {
  try {
    const { school_id, search, department, status } = req.query;
    const pagination = getPagination(req.query);
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user && req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }

    let query = `
      SELECT p.*, s.school_name, s.school_code,
             (SELECT COUNT(*) FROM certificates c
              WHERE c.program_id = p.id AND c.status = 'issued') AS issued_certificate_count
      FROM programs p
      LEFT JOIN schools s ON p.school_id = s.id
      WHERE 1=1
    `;
    const params = [];

    const effectiveSchoolId = userSchoolId || school_id;
    if (effectiveSchoolId) {
      query += ` AND p.school_id = ?`;
      params.push(effectiveSchoolId);
    }

    if (search) {
      query += ` AND (p.program_name LIKE ? OR p.program_code LIKE ? OR p.department LIKE ?)`;
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    if (department) {
      query += ` AND p.department = ?`;
      params.push(department);
    }

    if (status) {
      query += ` AND p.status = ?`;
      params.push(status);
    }

    query += ` ORDER BY p.created_at DESC`;

    let total;
    if (pagination.requested) {
      const countQuery = `
        SELECT COUNT(*) AS total
        FROM programs p
        LEFT JOIN schools s ON p.school_id = s.id
        WHERE 1=1
        ${effectiveSchoolId ? 'AND p.school_id = ?' : ''}
        ${search ? 'AND (p.program_name LIKE ? OR p.program_code LIKE ? OR p.department LIKE ?)' : ''}
        ${department ? 'AND p.department = ?' : ''}
        ${status ? 'AND p.status = ?' : ''}
      `;
      const countParams = params.slice();
      const [countRows] = await db.query(countQuery, countParams);
      total = countRows[0] ? countRows[0].total : 0;
      query += ` LIMIT ? OFFSET ?`;
      params.push(pagination.limit, pagination.offset);
    }

    const [programs] = await db.query(query, params);
    if (total === undefined) total = programs.length;

    const statsSchoolId = userSchoolId || school_id || null;
    const [programStatsRows] = await db.query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN p.status = 'active' THEN 1 ELSE 0 END), 0) AS active_total,
              COALESCE(SUM(CASE WHEN p.status = 'stopped' THEN 1 ELSE 0 END), 0) AS stopped_total
       FROM programs p
       WHERE (? IS NULL OR p.school_id = ?)`,
      [statsSchoolId, statsSchoolId]
    );
    const [certificateStatsRows] = await db.query(
      `SELECT COUNT(*) AS issued_total
       FROM certificates c
       WHERE c.status = 'issued'
         AND (? IS NULL OR c.school_id = ?)`,
      [statsSchoolId, statsSchoolId]
    );
    const programStats = programStatsRows[0] || {};
    const certificateStats = certificateStatsRows[0] || {};

    res.json({
      success: true,
      count: total,
      total,
      activeTotal: Number(programStats.active_total) || 0,
      stoppedTotal: Number(programStats.stopped_total) || 0,
      issuedTotal: Number(certificateStats.issued_total) || 0,
      programTotal: Number(programStats.total) || 0,
      page: pagination.page,
      limit: pagination.limit,
      programs
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new program
// @route   POST /api/programs
// @access  Private (Admin, School)
exports.createProgram = async (req, res, next) => {
  try {
    const {
      program_code, program_name, sub_name, department, education_system, duration, status
    } = req.body;

    if (!program_code || !program_name || !department) {
      return res.status(400).json({ success: false, message: 'Vui lòng điền mã chương trình, tên chương trình và khoa quản lý.' });
    }
    const schoolId = await getProgramSchoolId(req, res);
    if (!schoolId) return;

    const [existCode] = await db.query(
      'SELECT id FROM programs WHERE school_id = ? AND program_code = ?',
      [schoolId, program_code]
    );
    if (existCode.length > 0) {
      return res.status(400).json({ success: false, message: 'Mã chương trình đã tồn tại tại trường này. Vui lòng chọn mã khác.' });
    }

    const [existName] = await db.query(
      'SELECT id FROM programs WHERE school_id = ? AND program_name = ?',
      [schoolId, program_name]
    );
    if (existName.length > 0) {
      return res.status(400).json({ success: false, message: 'Tên chương trình đã tồn tại tại trường này. Vui lòng chọn tên khác.' });
    }

    const [result] = await db.query(
      `INSERT INTO programs (school_id, program_code, program_name, sub_name, department, education_system, duration, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        schoolId,
        program_code,
        program_name,
        sub_name || 'Chương trình chuẩn',
        department,
        education_system || 'Đại học chính quy',
        duration || '4 năm',
        status || 'active'
      ]
    );

    const [newProg] = await db.query('SELECT * FROM programs WHERE id = ?', [result.insertId]);

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'CREATE_PROGRAM', 'programs', ?, ?, ?)`,
        [req.user.id, result.insertId, `Tạo chương trình ${newProg[0].program_code} - ${newProg[0].program_name}`, req.ip]
      );
    }

    res.status(201).json({
      success: true,
      message: 'Tạo chương trình đào tạo mới thành công.',
      program: newProg[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Mã hoặc tên chương trình đã tồn tại tại trường này.' });
    }
    next(error);
  }
};

// @desc    Update program
// @route   PUT /api/programs/:id
// @access  Private (Admin, School)
exports.updateProgram = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { program_code, program_name, sub_name, department, education_system, duration, status } = req.body;

    if (!program_code || !program_name || !department) {
      return res.status(400).json({ success: false, message: 'Vui lòng điền mã chương trình, tên chương trình và khoa quản lý.' });
    }

    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const [programs] = await db.query(
      `SELECT id, school_id FROM programs WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (!programs.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương trình đào tạo.' });
    }
    const schoolId = Number(programs[0].school_id);

    const [existCode] = await db.query(
      'SELECT id FROM programs WHERE school_id = ? AND program_code = ? AND id != ?',
      [schoolId, program_code, id]
    );
    if (existCode.length > 0) {
      return res.status(400).json({ success: false, message: 'Mã chương trình đã tồn tại tại trường này. Vui lòng chọn mã khác.' });
    }

    const [existName] = await db.query(
      'SELECT id FROM programs WHERE school_id = ? AND program_name = ? AND id != ?',
      [schoolId, program_name, id]
    );
    if (existName.length > 0) {
      return res.status(400).json({ success: false, message: 'Tên chương trình đã tồn tại tại trường này. Vui lòng chọn tên khác.' });
    }

    await db.query(
      `UPDATE programs
       SET program_code = ?,
           program_name = ?,
           sub_name = ?,
           department = ?,
           education_system = ?,
           duration = ?,
           status = ?
       WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId
        ? [program_code, program_name, sub_name || '', department, education_system || 'Đại học chính quy', duration || '', status || 'active', id, userSchoolId]
        : [program_code, program_name, sub_name || '', department, education_system || 'Đại học chính quy', duration || '', status || 'active', id]
    );

    const [updated] = await db.query('SELECT * FROM programs WHERE id = ?', [id]);

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'UPDATE_PROGRAM', 'programs', ?, ?, ?)`,
        [req.user.id, id, `Cập nhật chương trình ${updated[0].program_code} - ${updated[0].program_name}`, req.ip]
      );
    }

    res.json({
      success: true,
      message: 'Cập nhật chương trình đào tạo thành công.',
      program: updated[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Mã hoặc tên chương trình đã tồn tại tại trường này.' });
    }
    next(error);
  }
};

// @desc    Delete program
// @route   DELETE /api/programs/:id
// @access  Private (Admin, School)
exports.deleteProgram = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const [programs] = await db.query(
      `SELECT program_code, program_name FROM programs WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (!programs.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương trình đào tạo.' });
    }
    const [linkedRows] = await db.query(
      `SELECT
         EXISTS (SELECT 1 FROM students WHERE program_id = ?) AS has_students,
         EXISTS (SELECT 1 FROM certificates WHERE program_id = ?) AS has_certificates`,
      [id, id]
    );
    if (Number(linkedRows[0].has_students) || Number(linkedRows[0].has_certificates)) {
      return res.status(409).json({
        success: false,
        message: 'Không thể xóa chương trình vì đang có sinh viên hoặc văn bằng liên quan.'
      });
    }
    await db.query(
      `DELETE FROM programs WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (req.user && programs.length > 0) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'DELETE_PROGRAM', 'programs', ?, ?, ?)`,
        [req.user.id, id, `Xóa chương trình ${programs[0].program_code} - ${programs[0].program_name}`, req.ip]
      );
    }
    res.json({ success: true, message: 'Xóa chương trình đào tạo thành công.' });
  } catch (error) {
    next(error);
  }
};
