const db = require('../config/database');
const { getPagination } = require('../utils/pagination');

const parseBoolean = (value) => {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return null;
};

// @desc    Get list of all schools
// @route   GET /api/schools
// @access  Public
exports.getSchools = async (req, res, next) => {
  try {
    const { search, school_type } = req.query;
    const pagination = getPagination(req.query);

    let query = `
      SELECT s.*,
             (SELECT COUNT(*) FROM certificates c WHERE c.school_id = s.id AND c.status = 'issued') AS issued_certificate_count
      FROM schools s
      WHERE 1=1
    `;
    const params = [];

    if (search) {
      query += ' AND (s.school_name LIKE ? OR s.school_code LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (school_type) {
      query += ' AND s.school_type = ?';
      params.push(school_type);
    }

    query += ' ORDER BY s.created_at DESC';

    let total;
    let verifiedTotal;
    if (pagination.requested) {
      const countQuery = `
        SELECT COUNT(*) AS total,
               COALESCE(SUM(CASE WHEN s.is_verified = TRUE THEN 1 ELSE 0 END), 0) AS verified_total
        FROM schools s
        WHERE 1=1
        ${search ? 'AND (s.school_name LIKE ? OR s.school_code LIKE ?)' : ''}
        ${school_type ? 'AND s.school_type = ?' : ''}
      `;
      const [countRows] = await db.query(countQuery, params);
      total = countRows[0] ? countRows[0].total : 0;
      verifiedTotal = countRows[0] ? countRows[0].verified_total : 0;
      query += ' LIMIT ? OFFSET ?';
      params.push(pagination.limit, pagination.offset);
    }

    const [schools] = await db.query(query, params);
    if (total === undefined) total = schools.length;
    if (verifiedTotal === undefined) {
      verifiedTotal = schools.filter((school) => parseBoolean(school.is_verified) === true).length;
    }

    res.json({
      success: true,
      count: total,
      total,
      verifiedTotal,
      page: pagination.page,
      limit: pagination.limit,
      schools
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single school by ID
// @route   GET /api/schools/:id
// @access  Public
exports.getSchoolById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `SELECT s.*,
              (SELECT COUNT(*) FROM certificates c WHERE c.school_id = s.id AND c.status = 'issued') AS issued_certificate_count
       FROM schools s
       WHERE s.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin cơ sở giáo dục.' });
    }

    res.json({
      success: true,
      school: rows[0]
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new school
// @route   POST /api/schools
// @access  Private (Admin)
exports.createSchool = async (req, res, next) => {
  try {
    const {
      user_id, school_name, school_code, school_type, establishment_year,
      license_number, website, logo_url, description, wallet_address, is_verified
    } = req.body;

    if (!school_name || !school_code) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp Tên trường và Mã trường.' });
    }
    const schoolIsVerified = is_verified === undefined ? false : parseBoolean(is_verified);
    if (schoolIsVerified === null) {
      return res.status(400).json({ success: false, message: 'Trạng thái xác minh không hợp lệ.' });
    }
    let schoolUserId = null;
    if (user_id !== undefined && user_id !== null && user_id !== '') {
      const [schoolUsers] = await db.query(
        "SELECT id FROM users WHERE id = ? AND role = 'school' LIMIT 1",
        [user_id]
      );
      if (!schoolUsers.length) {
        return res.status(400).json({ success: false, message: 'Tài khoản liên kết phải có vai trò trường học.' });
      }
      schoolUserId = schoolUsers[0].id;
    }

    // Kiểm tra trùng mã trường
    const [existCode] = await db.query('SELECT id FROM schools WHERE school_code = ?', [school_code]);
    if (existCode.length > 0) {
      return res.status(400).json({ success: false, message: 'Mã trường đã tồn tại trên hệ thống. Vui lòng chọn mã khác.' });
    }

    // Kiểm tra trùng tên trường
    const [existName] = await db.query('SELECT id FROM schools WHERE school_name = ?', [school_name]);
    if (existName.length > 0) {
      return res.status(400).json({ success: false, message: 'Tên trường đã tồn tại trên hệ thống. Vui lòng kiểm tra lại.' });
    }

    // Kiểm tra trùng số giấy phép hoạt động
    if (license_number) {
      const [existLicense] = await db.query('SELECT id FROM schools WHERE license_number = ?', [license_number]);
      if (existLicense.length > 0) {
        return res.status(400).json({ success: false, message: 'Số giấy phép hoạt động này đã được sử dụng bởi cơ sở khác. Vui lòng kiểm tra lại.' });
      }
    }

    const [result] = await db.query(
      `INSERT INTO schools (user_id, school_name, school_code, school_type, establishment_year, license_number, website, logo_url, description, wallet_address, is_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        schoolUserId,
        school_name, school_code, school_type || 'university', establishment_year || 2000,
        license_number || null, website || null, logo_url || null, description || null, wallet_address || null,
        schoolIsVerified
      ]
    );

    const [newSchool] = await db.query(
      `SELECT s.*,
              (SELECT COUNT(*) FROM certificates c WHERE c.school_id = s.id AND c.status = 'issued') AS issued_certificate_count
       FROM schools s
       WHERE s.id = ?`,
      [result.insertId]
    );

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'CREATE_SCHOOL', 'schools', ?, ?, ?)`,
        [req.user.id, result.insertId, `Thêm cơ sở đào tạo ${school_name} (${school_code})`, req.ip]
      );
    }

    res.status(201).json({
      success: true,
      message: 'Thêm mới cơ sở giáo dục thành công.',
      school: newSchool[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.sqlMessage && error.sqlMessage.includes('uq_school_user')) {
        return res.status(400).json({ success: false, message: 'Tài khoản này đã được liên kết với một trường khác.' });
      }
      return res.status(400).json({ success: false, message: 'Mã trường hoặc địa chỉ ví đã tồn tại.' });
    }
    next(error);
  }
};

// @desc    Update school info
// @route   PUT /api/schools/:id
// @access  Private (Admin)
exports.updateSchool = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      user_id, school_name, school_code, school_type, establishment_year, license_number,
      website, logo_url, description, wallet_address, is_verified
    } = req.body;

    if (!school_name || !school_code) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp Tên trường và Mã trường.' });
    }
    const [existingSchools] = await db.query('SELECT user_id, is_verified FROM schools WHERE id = ? LIMIT 1', [id]);
    if (!existingSchools.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cơ sở giáo dục.' });
    }
    const isSchoolUser = req.user?.role === 'school';
    if (isSchoolUser) {
      const [managedSchools] = await db.query('SELECT id FROM schools WHERE user_id = ? AND id = ? LIMIT 1', [req.user.id, id]);
      if (!managedSchools.length) {
        return res.status(403).json({ success: false, message: 'Bạn chỉ có thể cập nhật thông tin trường đang quản lý.' });
      }
    }
    let schoolUserId = isSchoolUser || user_id === undefined ? existingSchools[0].user_id : null;
    const schoolIsVerified = isSchoolUser || is_verified === undefined
      ? parseBoolean(existingSchools[0].is_verified) === true
      : parseBoolean(is_verified);
    if (schoolIsVerified === null) {
      return res.status(400).json({ success: false, message: 'Trạng thái xác minh không hợp lệ.' });
    }
    if (!isSchoolUser && user_id !== undefined && user_id !== null && user_id !== '') {
      const [schoolUsers] = await db.query(
        "SELECT id FROM users WHERE id = ? AND role = 'school' LIMIT 1",
        [user_id]
      );
      if (!schoolUsers.length) {
        return res.status(400).json({ success: false, message: 'Tài khoản liên kết phải có vai trò trường học.' });
      }
      schoolUserId = schoolUsers[0].id;
    }

    // Kiểm tra trùng mã trường (ngoại trừ bản ghi hiện tại)
    const [existCode] = await db.query('SELECT id FROM schools WHERE school_code = ? AND id != ?', [school_code, id]);
    if (existCode.length > 0) {
      return res.status(400).json({ success: false, message: 'Mã trường đã tồn tại trên hệ thống. Vui lòng chọn mã khác.' });
    }

    // Kiểm tra trùng tên trường (ngoại trừ bản ghi hiện tại)
    const [existName] = await db.query('SELECT id FROM schools WHERE school_name = ? AND id != ?', [school_name, id]);
    if (existName.length > 0) {
      return res.status(400).json({ success: false, message: 'Tên trường đã tồn tại trên hệ thống. Vui lòng kiểm tra lại.' });
    }

    // Kiểm tra trùng số giấy phép hoạt động (ngoại trừ bản ghi hiện tại)
    if (license_number) {
      const [existLicense] = await db.query('SELECT id FROM schools WHERE license_number = ? AND id != ?', [license_number, id]);
      if (existLicense.length > 0) {
        return res.status(400).json({ success: false, message: 'Số giấy phép hoạt động này đã được sử dụng bởi cơ sở khác. Vui lòng kiểm tra lại.' });
      }
    }

    await db.query(
      `UPDATE schools
       SET user_id = ?,
           school_name = ?,
           school_code = ?,
           school_type = ?,
           establishment_year = ?,
           license_number = ?,
           website = ?,
           logo_url = ?,
           description = ?,
           wallet_address = ?,
           is_verified = ?
       WHERE id = ?`,
      [
        schoolUserId,
        school_name,
        school_code,
        school_type || 'university',
        establishment_year || null,
        license_number || null,
        website || null,
        logo_url || null,
        description || null,
        wallet_address || null,
        schoolIsVerified,
        id
      ]
    );

    const [updated] = await db.query(
      `SELECT s.*,
              (SELECT COUNT(*) FROM certificates c WHERE c.school_id = s.id AND c.status = 'issued') AS issued_certificate_count
       FROM schools s
       WHERE s.id = ?`,
      [id]
    );

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'UPDATE_SCHOOL', 'schools', ?, ?, ?)`,
        [req.user.id, id, `Cập nhật cơ sở đào tạo ${school_name} (${school_code})`, req.ip]
      );
    }

    res.json({
      success: true,
      message: 'Cập nhật cơ sở giáo dục thành công.',
      school: updated[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.sqlMessage && error.sqlMessage.includes('uq_school_user')) {
        return res.status(400).json({ success: false, message: 'Tài khoản này đã được liên kết với một trường khác.' });
      }
      return res.status(400).json({ success: false, message: 'Mã trường đã tồn tại.' });
    }
    next(error);
  }
};

// @desc    Delete school
// @route   DELETE /api/schools/:id
// @access  Private (Admin)
exports.deleteSchool = async (req, res, next) => {
  try {
    const { id } = req.params;
    const [schools] = await db.query('SELECT school_name, school_code FROM schools WHERE id = ?', [id]);
    if (!schools.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy trường học.' });
    }
    const [dependencyRows] = await db.query(
      `SELECT
         EXISTS (SELECT 1 FROM programs WHERE school_id = ?) AS has_programs,
         EXISTS (SELECT 1 FROM students WHERE school_id = ?) AS has_students,
         EXISTS (SELECT 1 FROM certificates WHERE school_id = ?) AS has_certificates`,
      [id, id, id]
    );
    if (
      Number(dependencyRows[0].has_programs)
      || Number(dependencyRows[0].has_students)
      || Number(dependencyRows[0].has_certificates)
    ) {
      return res.status(409).json({
        success: false,
        message: 'Không thể xóa trường vì đang có chương trình đào tạo, sinh viên hoặc văn bằng liên quan.'
      });
    }
    await db.query('DELETE FROM schools WHERE id = ?', [id]);
    if (req.user && schools.length > 0) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'DELETE_SCHOOL', 'schools', ?, ?, ?)`,
        [req.user.id, id, `Xóa cơ sở đào tạo ${schools[0].school_name} (${schools[0].school_code})`, req.ip]
      );
    }
    res.json({ success: true, message: 'Xóa cơ sở giáo dục thành công.' });
  } catch (error) {
    next(error);
  }
};
