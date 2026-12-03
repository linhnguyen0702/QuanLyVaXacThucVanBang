const db = require('../config/database');
const { getPagination } = require('../utils/pagination');

const isValidDateOfBirth = (dateOfBirth) => {
  if (typeof dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    return false;
  }

  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const parsedDate = new Date(0);
  parsedDate.setUTCHours(0, 0, 0, 0);
  parsedDate.setUTCFullYear(year, month - 1, day);

  return parsedDate.toISOString().slice(0, 10) === dateOfBirth;
};

const isAtLeastEighteen = (dateOfBirth, today = new Date()) => {
  const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number);
  let age = today.getFullYear() - birthYear;
  const birthdayHasPassed = today.getMonth() + 1 > birthMonth
    || (today.getMonth() + 1 === birthMonth && today.getDate() >= birthDay);

  if (!birthdayHasPassed) age -= 1;
  return age >= 18;
};

const normalizeSchoolName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

const getUserSchoolId = async (user) => {
  if (!user || user.role !== 'school') return null;
  const [schools] = await db.query('SELECT id FROM schools WHERE user_id = ? LIMIT 1', [user.id]);
  return schools[0] ? Number(schools[0].id) : null;
};

// @desc    Get all students
// @route   GET /api/students
// @access  Private / Public (school-scoped for school accounts)
exports.getStudents = async (req, res, next) => {
  try {
    const { search, school_id, status, department } = req.query;
    const pagination = getPagination(req.query);
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user && req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }

    let query = `
      SELECT st.*, COALESCE(s.school_name, st.school_name) AS school_name, s.school_code,
             p.program_name,
             EXISTS (
               SELECT 1 FROM certificates c
               WHERE c.student_id = st.id AND c.status = 'issued'
             ) AS has_issued_certificate
      FROM students st
      LEFT JOIN schools s ON st.school_id = s.id
      LEFT JOIN programs p ON p.id = st.program_id
      WHERE 1=1
    `;
    const params = [];
    const effectiveSchoolId = userSchoolId || school_id;

    if (search) {
      query += ` AND (st.student_code LIKE ? OR st.full_name LIKE ? OR st.email LIKE ? OR st.id_number LIKE ? OR COALESCE(s.school_name, st.school_name) LIKE ?)`;
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
    }

    if (effectiveSchoolId) {
      query += ` AND st.school_id = ?`;
      params.push(effectiveSchoolId);
    }

    if (status) {
      query += ` AND st.graduation_status = ?`;
      params.push(status);
    }

    if (department) {
      query += ` AND st.department = ?`;
      params.push(department);
    }

    query += ` ORDER BY st.created_at DESC`;

    let total;
    if (pagination.requested) {
      const countQuery = `
        SELECT COUNT(*) AS total
        FROM students st
        LEFT JOIN schools s ON st.school_id = s.id
        WHERE 1=1
        ${search ? 'AND (st.student_code LIKE ? OR st.full_name LIKE ? OR st.email LIKE ? OR st.id_number LIKE ? OR COALESCE(s.school_name, st.school_name) LIKE ?)' : ''}
        ${effectiveSchoolId ? 'AND st.school_id = ?' : ''}
        ${status ? 'AND st.graduation_status = ?' : ''}
        ${department ? 'AND st.department = ?' : ''}
      `;
      const [countRows] = await db.query(countQuery, params);
      total = countRows[0] ? countRows[0].total : 0;
      query += ` LIMIT ? OFFSET ?`;
      params.push(pagination.limit, pagination.offset);
    }

    const [students] = await db.query(query, params);
    if (total === undefined) total = students.length;

    res.json({
      success: true,
      count: total,
      total,
      page: pagination.page,
      limit: pagination.limit,
      students
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get student by ID or Student Code
// @route   GET /api/students/:id
// @access  Public / Private
exports.getStudentById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `SELECT st.*, COALESCE(s.school_name, st.school_name) AS school_name, s.school_code,
              p.program_name,
              EXISTS (
                SELECT 1 FROM certificates c
                WHERE c.student_id = st.id AND c.status = 'issued'
              ) AS has_issued_certificate
       FROM students st
       LEFT JOIN schools s ON st.school_id = s.id
       LEFT JOIN programs p ON p.id = st.program_id
       WHERE (st.id = ? OR st.student_code = ? OR st.email = ?)
         ${req.user && req.user.role === 'school' ? 'AND st.school_id = (SELECT id FROM schools WHERE user_id = ? LIMIT 1)' : ''}`,
      req.user && req.user.role === 'school' ? [id, id, id, req.user.id] : [id, id, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin sinh viên.' });
    }

    res.json({
      success: true,
      student: rows[0]
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Add a new student
// @route   POST /api/students
// @access  Private (Admin, School, Officer)
exports.createStudent = async (req, res, next) => {
  try {
    const {
      school_id, program_id, school_name, student_code, full_name, email, date_of_birth,
      gender, id_number, place_of_birth, nationality, department, class_name, graduation_status
    } = req.body;

    if (!student_code || !full_name || !email || !id_number || !date_of_birth) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp đủ thông tin sinh viên bắt buộc (MSSV, Họ tên, Email, Ngày sinh, Số CCCD).' });
    }

    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const selectedSchoolId = userSchoolId || school_id;
    const trimmedSchoolName = typeof school_name === 'string' ? school_name.trim() : '';
    if (!selectedSchoolId && !trimmedSchoolName) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng chọn trường học có trong danh sách Quản lý trường học.'
      });
    }

    let matchedSchool;
    if (selectedSchoolId) {
      const [schoolRows] = await db.query(
        'SELECT id, school_name, school_code FROM schools WHERE id = ? LIMIT 1',
        [selectedSchoolId]
      );
      matchedSchool = schoolRows[0];
      if (
        matchedSchool &&
        trimmedSchoolName &&
        normalizeSchoolName(trimmedSchoolName) !== normalizeSchoolName(matchedSchool.school_name) &&
        normalizeSchoolName(trimmedSchoolName) !== normalizeSchoolName(matchedSchool.school_code)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Trường học không khớp với danh sách Quản lý trường học. Vui lòng đồng bộ lại danh sách.'
        });
      }
    } else {
      const [schoolRows] = await db.query(
        `SELECT id, school_name, school_code
         FROM schools
         WHERE LOWER(TRIM(school_name)) = LOWER(TRIM(?))
            OR LOWER(TRIM(school_code)) = LOWER(TRIM(?))
         LIMIT 1`,
        [trimmedSchoolName, trimmedSchoolName]
      );
      matchedSchool = schoolRows[0];
    }

    if (!matchedSchool) {
      return res.status(400).json({
        success: false,
        message: 'Trường học không có trong danh sách Quản lý trường học. Vui lòng đồng bộ hoặc thêm trường trước khi tạo sinh viên.'
      });
    }

    if (userSchoolId && Number(matchedSchool.id) !== userSchoolId) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể thêm sinh viên thuộc trường đang quản lý.' });
    }
    if (!program_id) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn chương trình đào tạo của sinh viên.' });
    }
    const [programRows] = await db.query(
      'SELECT id, program_name FROM programs WHERE id = ? AND school_id = ? LIMIT 1',
      [program_id, matchedSchool.id]
    );
    if (!programRows.length) {
      return res.status(400).json({ success: false, message: 'Chương trình đào tạo không thuộc trường đã chọn.' });
    }
    const studentDepartment = typeof department === 'string' ? department.trim() : '';
    if (!studentDepartment || normalizeSchoolName(studentDepartment) !== normalizeSchoolName(programRows[0].program_name)) {
      return res.status(400).json({
        success: false,
        message: `Ngành của sinh viên phải khớp với tên chương trình "${programRows[0].program_name}".`
      });
    }

    if (!isValidDateOfBirth(date_of_birth)) {
      return res.status(400).json({ success: false, message: 'Ngày sinh không hợp lệ.' });
    }

    if (!isAtLeastEighteen(date_of_birth)) {
      return res.status(400).json({ success: false, message: 'Sinh viên phải đủ 18 tuổi mới có thể tạo hồ sơ.' });
    }

    const trimmedCode = String(student_code).trim();
    const trimmedEmail = String(email).trim();
    const trimmedIdNumber = String(id_number).trim();

    // 1. Kiểm tra định dạng Email (email thường hoặc edu)
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Email không đúng định dạng email thường hoặc email edu.' 
      });
    }

    // 2. Kiểm tra định dạng CCCD (phải đủ đúng 12 chữ số)
    const cccdRegex = /^\d{12}$/;
    if (!cccdRegex.test(trimmedIdNumber)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Số CCCD không đủ 12 chữ số hoặc không đúng định dạng CCCD.' 
      });
    }

    // 3. Kiểm tra trùng mã số sinh viên (MSSV)
    const [existingCode] = await db.query(
      'SELECT id FROM students WHERE student_code = ?',
      [trimmedCode]
    );
    if (existingCode.length > 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'kiểm tra lại mã số sinh viên' 
      });
    }

    // Kiểm tra trùng Email
    const [existingEmail] = await db.query(
      'SELECT id FROM students WHERE email = ?',
      [trimmedEmail]
    );
    if (existingEmail.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã tồn tại trong hệ thống.'
      });
    }

    // Kiểm tra trùng CCCD
    const [existingCccd] = await db.query(
      'SELECT id FROM students WHERE id_number = ?',
      [trimmedIdNumber]
    );
    if (existingCccd.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Số CCCD này đã tồn tại trong hệ thống.'
      });
    }

    const [result] = await db.query(
      `INSERT INTO students (school_id, program_id, school_name, student_code, full_name, email, date_of_birth, gender, id_number, place_of_birth, nationality, department, class_name, graduation_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        matchedSchool.id,
        program_id,
        matchedSchool.school_name,
        trimmedCode,
        full_name.trim(),
        trimmedEmail,
        date_of_birth,
        gender || 'Nam',
        trimmedIdNumber,
        place_of_birth || null,
        nationality || 'Việt Nam',
        studentDepartment,
        class_name || 'K65',
        graduation_status || 'eligible'
      ]
    );

    const [newStudent] = await db.query(
      `SELECT st.*, COALESCE(s.school_name, st.school_name) AS school_name, s.school_code,
              p.program_name
       FROM students st
       LEFT JOIN schools s ON st.school_id = s.id
       LEFT JOIN programs p ON p.id = st.program_id
       WHERE st.id = ?`,
      [result.insertId]
    );

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'CREATE_STUDENT', 'students', ?, ?, ?)`,
        [req.user.id, result.insertId, `Tạo hồ sơ sinh viên ${newStudent[0].student_code} - ${newStudent[0].full_name}`, req.ip]
      );
    }

    res.status(201).json({
      success: true,
      message: 'Thêm mới sinh viên thành công.',
      student: newStudent[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.sqlMessage && error.sqlMessage.includes('id_number')) {
        return res.status(400).json({ success: false, message: 'Số CCCD này đã tồn tại trong hệ thống.' });
      }
      if (error.sqlMessage && error.sqlMessage.includes('email')) {
        return res.status(400).json({ success: false, message: 'Email này đã tồn tại trong hệ thống.' });
      }
      return res.status(400).json({ success: false, message: 'kiểm tra lại mã số sinh viên' });
    }
    next(error);
  }
};

// @desc    Update student info
// @route   PUT /api/students/:id
// @access  Private (Admin, School, Officer)
exports.updateStudent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const [existingStudents] = await db.query(
      `SELECT st.id,
              st.school_id,
              st.program_id,
             st.department,
              EXISTS (
                SELECT 1 FROM certificates c
                WHERE c.student_id = st.id AND c.status = 'issued'
              ) AS has_issued_certificate
       FROM students st
       WHERE st.id = ? ${userSchoolId ? 'AND st.school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (existingStudents.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông tin sinh viên.' });
    }

    const isCertificateIssued = Number(existingStudents[0].has_issued_certificate) === 1;
    if (isCertificateIssued) {
      const editableFields = new Set(['email', 'id_number']);
      const hasLockedField = Object.keys(req.body).some((field) => !editableFields.has(field));
      if (hasLockedField) {
        return res.status(400).json({
          success: false,
          message: 'Sinh viên đã được cấp văn bằng, chỉ có thể chỉnh sửa email và CCCD.'
        });
      }
    }

    const {
      school_id, program_id, school_name, full_name, email, date_of_birth, gender, id_number,
      place_of_birth, nationality, department, class_name, graduation_status
    } = req.body;

    const trimmedEmail = typeof email === 'string' ? email.trim() : email;
    const trimmedIdNumber = typeof id_number === 'string' ? id_number.trim() : id_number;

    if (trimmedEmail !== undefined && trimmedEmail !== null) {
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(trimmedEmail)) {
        return res.status(400).json({ success: false, message: 'Email không đúng định dạng email thường hoặc email edu.' });
      }

      const [existingEmail] = await db.query(
        'SELECT id FROM students WHERE email = ? AND id <> ?',
        [trimmedEmail, id]
      );
      if (existingEmail.length > 0) {
        return res.status(400).json({ success: false, message: 'Email này đã tồn tại trong hệ thống.' });
      }
    }

    if (trimmedIdNumber !== undefined && trimmedIdNumber !== null) {
      if (!/^\d{12}$/.test(trimmedIdNumber)) {
        return res.status(400).json({ success: false, message: 'Số CCCD không đủ 12 chữ số hoặc không đúng định dạng CCCD.' });
      }

      const [existingCccd] = await db.query(
        'SELECT id FROM students WHERE id_number = ? AND id <> ?',
        [trimmedIdNumber, id]
      );
      if (existingCccd.length > 0) {
        return res.status(400).json({ success: false, message: 'Số CCCD này đã tồn tại trong hệ thống.' });
      }
    }

    if (date_of_birth !== undefined && date_of_birth !== null && date_of_birth !== '') {
      if (!isValidDateOfBirth(date_of_birth)) {
        return res.status(400).json({ success: false, message: 'Ngày sinh không hợp lệ.' });
      }

      if (!isAtLeastEighteen(date_of_birth)) {
        return res.status(400).json({ success: false, message: 'Sinh viên phải đủ 18 tuổi mới có thể cập nhật hồ sơ.' });
      }
    }

    let resolvedSchoolId = null;
    let resolvedSchoolName = null;
    const trimmedSchoolName = typeof school_name === 'string' ? school_name.trim() : '';
    const hasSchoolId = school_id !== undefined && school_id !== null && school_id !== '';
    if (hasSchoolId || trimmedSchoolName) {
      const [schoolRows] = hasSchoolId
        ? await db.query(
          'SELECT id, school_name, school_code FROM schools WHERE id = ? LIMIT 1',
          [school_id]
        )
        : await db.query(
          `SELECT id, school_name, school_code
           FROM schools
           WHERE LOWER(TRIM(school_name)) = LOWER(TRIM(?))
              OR LOWER(TRIM(school_code)) = LOWER(TRIM(?))
           LIMIT 1`,
          [trimmedSchoolName, trimmedSchoolName]
        );
      const matchedSchool = schoolRows[0];
      if (!matchedSchool) {
        return res.status(400).json({
          success: false,
          message: 'Không tìm thấy trường học trong danh sách Quản lý trường học.'
        });
      }
      if (
        trimmedSchoolName &&
        normalizeSchoolName(trimmedSchoolName) !== normalizeSchoolName(matchedSchool.school_name) &&
        normalizeSchoolName(trimmedSchoolName) !== normalizeSchoolName(matchedSchool.school_code)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Trường học không khớp với danh sách Quản lý trường học. Vui lòng đồng bộ lại danh sách.'
        });
      }
      resolvedSchoolId = matchedSchool.id;
      resolvedSchoolName = matchedSchool.school_name;
    }

    const targetSchoolId = resolvedSchoolId || Number(existingStudents[0].school_id);
    const targetProgramId = program_id === undefined || program_id === null || program_id === ''
      ? existingStudents[0].program_id
      : Number(program_id);
    const targetDepartment = department === undefined || department === null
      ? existingStudents[0].department
      : String(department).trim();
    if (userSchoolId && targetSchoolId !== userSchoolId) {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể quản lý sinh viên thuộc trường đang quản lý.' });
    }
    if (targetProgramId) {
      const [programRows] = await db.query(
        'SELECT id, program_name FROM programs WHERE id = ? AND school_id = ? LIMIT 1',
        [targetProgramId, targetSchoolId]
      );
      if (!programRows.length) {
        return res.status(400).json({ success: false, message: 'Chương trình đào tạo không thuộc trường đã chọn.' });
      }
      if (!targetDepartment || normalizeSchoolName(targetDepartment) !== normalizeSchoolName(programRows[0].program_name)) {
        return res.status(400).json({
          success: false,
          message: `Ngành của sinh viên phải khớp với tên chương trình "${programRows[0].program_name}".`
        });
      }
    } else if (program_id !== undefined || resolvedSchoolId || department !== undefined) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn chương trình đào tạo thuộc trường đã chọn.' });
    }

    const canEditIssuedStudent = Object.keys(req.body).every((field) => ['email', 'id_number'].includes(field));
    const [updateResult] = await db.query(
      `UPDATE students
       SET school_id = COALESCE(?, school_id),
           program_id = COALESCE(?, program_id),
           school_name = COALESCE(?, school_name),
           full_name = COALESCE(?, full_name),
           email = COALESCE(?, email),
           date_of_birth = COALESCE(?, date_of_birth),
           gender = COALESCE(?, gender),
           id_number = COALESCE(?, id_number),
           place_of_birth = COALESCE(?, place_of_birth),
           nationality = COALESCE(?, nationality),
           department = COALESCE(?, department),
           class_name = COALESCE(?, class_name),
           graduation_status = COALESCE(?, graduation_status)
       WHERE id = ?
         AND (? = 1 OR NOT EXISTS (
           SELECT 1 FROM certificates c
           WHERE c.student_id = students.id AND c.status = 'issued'
         ))`,
      [resolvedSchoolId, targetProgramId, resolvedSchoolName, full_name, trimmedEmail, date_of_birth, gender, trimmedIdNumber, place_of_birth, nationality, targetDepartment, class_name, graduation_status, id, canEditIssuedStudent ? 1 : 0]
    );

    if (updateResult.affectedRows === 0 && !canEditIssuedStudent) {
      const [issuedCertificates] = await db.query(
        `SELECT EXISTS (
           SELECT 1 FROM certificates c
           WHERE c.student_id = ? AND c.status = 'issued'
         ) AS has_issued_certificate`,
        [id]
      );
      if (issuedCertificates[0] && Number(issuedCertificates[0].has_issued_certificate) === 1) {
        return res.status(400).json({
          success: false,
          message: 'Sinh viên đã được cấp văn bằng, chỉ có thể chỉnh sửa email và CCCD.'
        });
      }
    }

    const [updated] = await db.query(
      `SELECT st.*, COALESCE(s.school_name, st.school_name) AS school_name, s.school_code,
              p.program_name
       FROM students st
       LEFT JOIN schools s ON st.school_id = s.id
       LEFT JOIN programs p ON p.id = st.program_id
       WHERE st.id = ?`,
      [id]
    );

    if (req.user) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'UPDATE_STUDENT', 'students', ?, ?, ?)`,
        [req.user.id, id, `Cập nhật hồ sơ sinh viên ${updated[0] ? updated[0].student_code : id}`, req.ip]
      );
    }

    res.json({
      success: true,
      message: 'Cập nhật sinh viên thành công.',
      student: updated[0]
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      if (error.sqlMessage && error.sqlMessage.includes('id_number')) {
        return res.status(400).json({ success: false, message: 'Số CCCD này đã tồn tại trong hệ thống.' });
      }
      if (error.sqlMessage && error.sqlMessage.includes('email')) {
        return res.status(400).json({ success: false, message: 'Email này đã tồn tại trong hệ thống.' });
      }
    }
    next(error);
  }
};

// @desc    Delete student
// @route   DELETE /api/students/:id
// @access  Private (Admin, School)
exports.deleteStudent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userSchoolId = await getUserSchoolId(req.user);
    if (req.user.role === 'school' && !userSchoolId) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với trường học.' });
    }
    const [students] = await db.query(
      `SELECT student_code, full_name FROM students WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (!students.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy sinh viên thuộc phạm vi quản lý.' });
    }
    await db.query(
      `DELETE FROM students WHERE id = ? ${userSchoolId ? 'AND school_id = ?' : ''}`,
      userSchoolId ? [id, userSchoolId] : [id]
    );
    if (req.user && students.length > 0) {
      await db.query(
        `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_value, ip_address)
         VALUES (?, 'DELETE_STUDENT', 'students', ?, ?, ?)`,
        [req.user.id, id, `Xóa hồ sơ sinh viên ${students[0].student_code} - ${students[0].full_name}`, req.ip]
      );
    }
    res.json({ success: true, message: 'Xóa sinh viên thành công.' });
  } catch (error) {
    next(error);
  }
};
