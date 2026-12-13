import React, { useState, useEffect, useCallback } from 'react';
import { 
  FaPlus, FaSearch, FaEye, FaEdit, FaTrash, FaUserGraduate, 
  FaTimes, FaCheck, FaFileUpload, FaSpinner 
} from 'react-icons/fa';
import * as XLSX from 'xlsx';
import { api } from '../../services/api';
import { formatDateForInput, formatDateDisplay } from '../../utils/dateUtils';
import Pagination from '../../components/Pagination/Pagination';

const PAGE_SIZE = 10;

const getTodayDate = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const isAtLeastEighteen = (dateOfBirth) => {
  const [birthYear, birthMonth, birthDay] = dateOfBirth.split('-').map(Number);
  const today = new Date();
  let age = today.getFullYear() - birthYear;
  const birthdayHasPassed = today.getMonth() + 1 > birthMonth
    || (today.getMonth() + 1 === birthMonth && today.getDate() >= birthDay);

  if (!birthdayHasPassed) age -= 1;
  return age >= 18;
};

const normalizeHeader = (value) => String(value || '')
  .trim()
  .toLocaleLowerCase('vi')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^a-z0-9]/g, '');

const normalizeImportDate = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const dayFirst = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dayFirst) {
    return `${dayFirst[3]}-${dayFirst[2].padStart(2, '0')}-${dayFirst[1].padStart(2, '0')}`;
  }
  return '';
};

const readImportField = (row, aliases) => {
  const normalized = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));
  for (const alias of aliases) {
    const value = normalized.get(normalizeHeader(alias));
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
};

const SchoolStudents = ({ onNavigate }) => {
  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch (error) {
      return null;
    }
  })();
  const isSchoolUser = currentUser?.role === 'school';
  const todayDate = getTodayDate();
  const [students, setStudents] = useState([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [alertModal, setAlertModal] = useState({ open: false, title: '', message: '', type: 'warning' });
  const [schools, setSchools] = useState([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [schoolsError, setSchoolsError] = useState('');
  const [programs, setPrograms] = useState([]);
  const [programsLoading, setProgramsLoading] = useState(false);
  const [programsError, setProgramsError] = useState('');
  const [importSchoolId, setImportSchoolId] = useState('');
  const [importProgramId, setImportProgramId] = useState('');
  const [importRows, setImportRows] = useState([]);
  const [importFileName, setImportFileName] = useState('');
  const [importProcessing, setImportProcessing] = useState(false);
  const [importResult, setImportResult] = useState('');
  const [schoolSyncModalOpen, setSchoolSyncModalOpen] = useState(false);
  const [schoolSyncMessage, setSchoolSyncMessage] = useState('');

  const showAlertModal = (message, title = 'Thông báo hệ thống', type = 'warning') => {
    setAlertModal({ open: true, title, message, type });
  };

  const [formData, setFormData] = useState({
    studentCode: '',
    fullName: '',
    schoolId: '',
    programId: '',
    schoolName: '',
    email: '',
    dob: '',
    gender: 'Nam',
    idNumber: '',
    placeOfBirth: '',
    department: '',
    className: '',
    graduationStatus: 'eligible'
  });

  // Regex hỗ trợ kiểm tra trực tiếp khi nhập
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const cccdRegex = /^\d{12}$/;

  const isEmailInvalid = formData.email.trim().length > 0 && !emailRegex.test(formData.email.trim());
  const isCccdInvalid = formData.idNumber.trim().length > 0 && !cccdRegex.test(formData.idNumber.trim());
  const isCertificateIssued = Boolean(selectedStudent?.has_issued_certificate);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getStudents({
        search: searchQuery,
        school_id: schoolFilter,
        status: statusFilter,
        department: deptFilter,
        page,
        limit: PAGE_SIZE
      });
      if (res && res.success) {
        setStudents(res.students || []);
        setTotalStudents(res.total || 0);
      }
    } catch (err) {
      console.error('Lỗi khi tải danh sách sinh viên:', err);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, schoolFilter, statusFilter, deptFilter, page]);

  const fetchSchools = useCallback(async () => {
    setSchoolsLoading(true);
    setSchoolsError('');
    try {
      const response = await api.getSchools();
      if (!response?.success || !Array.isArray(response.schools)) {
        throw new Error(response?.message || 'Không thể tải danh sách trường học.');
      }
      const availableSchools = isSchoolUser
        ? response.schools.filter((school) => Number(school.user_id) === Number(currentUser.id))
        : response.schools;
      setSchools(availableSchools);
      if (isSchoolUser && !availableSchools.length) {
        setSchoolsError('Tài khoản chưa được liên kết với trường học.');
      }
      return availableSchools;
    } catch (error) {
      console.error('Lỗi khi tải danh sách trường học:', error);
      setSchoolsError(error.message || 'Không thể kết nối máy chủ để tải danh sách trường học.');
      return null;
    } finally {
      setSchoolsLoading(false);
    }
  }, [currentUser?.id, isSchoolUser]);

  const fetchProgramsForSchool = useCallback(async (schoolId) => {
    setPrograms([]);
    setProgramsError('');
    if (!schoolId) return [];
    setProgramsLoading(true);
    try {
      const response = await api.getPrograms({ school_id: schoolId });
      if (!response?.success || !Array.isArray(response.programs)) {
        throw new Error(response?.message || 'Không thể tải chương trình đào tạo.');
      }
      const schoolPrograms = response.programs.filter((program) => Number(program.school_id) === Number(schoolId));
      setPrograms(schoolPrograms);
      return schoolPrograms;
    } catch (error) {
      setProgramsError(error.message || 'Không thể tải chương trình đào tạo.');
      return null;
    } finally {
      setProgramsLoading(false);
    }
  }, []);

  const handleSchoolChange = (schoolId) => {
    const selectedSchool = schools.find((school) => String(school.id) === String(schoolId));
    setFormData((current) => ({
      ...current,
      schoolId,
      schoolName: selectedSchool?.school_name || '',
      programId: '',
      department: ''
    }));
    fetchProgramsForSchool(schoolId);
  };

  const handleProgramChange = (programId) => {
    const selectedProgram = programs.find((program) => String(program.id) === String(programId));
    setFormData((current) => ({
      ...current,
      programId,
      department: selectedProgram?.program_name || ''
    }));
  };

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  useEffect(() => {
    let active = true;
    const loadSchoolFilter = async () => {
      const availableSchools = await fetchSchools();
      if (active && isSchoolUser && availableSchools?.[0]) {
        setSchoolFilter(String(availableSchools[0].id));
      }
    };
    loadSchoolFilter();
    return () => { active = false; };
  }, [fetchSchools, isSchoolUser]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const handleOpenAdd = async () => {
    setFormError('');
    setSchoolSyncMessage('');
    const availableSchools = await fetchSchools();
    const defaultSchool = isSchoolUser ? availableSchools?.[0] : null;
    setFormData({
      studentCode: '',
      fullName: '',
      schoolId: defaultSchool ? String(defaultSchool.id) : '',
      programId: '',
      schoolName: defaultSchool?.school_name || '',
      email: '',
      dob: '',
      gender: 'Nam',
      idNumber: '',
      placeOfBirth: '',
      department: '',
      className: '',
      graduationStatus: 'eligible'
    });
    setIsAddOpen(true);
    if (defaultSchool) fetchProgramsForSchool(defaultSchool.id);
  };

  const handleOpenImport = async () => {
    setImportRows([]);
    setImportFileName('');
    setImportResult('');
    setImportProgramId('');
    const availableSchools = await fetchSchools();
    const defaultSchool = isSchoolUser ? availableSchools?.[0] : null;
    setImportSchoolId(defaultSchool ? String(defaultSchool.id) : '');
    if (defaultSchool) fetchProgramsForSchool(defaultSchool.id);
    setIsImportOpen(true);
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const code = (formData.studentCode || '').trim();
    const name = (formData.fullName || '').trim();
    const emailStr = (formData.email || '').trim();
    const idNum = (formData.idNumber || '').trim();
    const dobStr = (formData.dob || '').trim();
    const schoolId = formData.schoolId;
    const programId = formData.programId;

    if (!code || !name || !emailStr || !idNum || !dobStr) {
      setFormError('Vui lòng nhập đầy đủ thông tin bắt buộc (MSSV, Họ tên, Email, Ngày sinh, Số CCCD)!');
      return;
    }

    if (!schoolId) {
      setFormError('Vui lòng chọn trường học.');
      return;
    }
    if (!programId) {
      setFormError('Vui lòng chọn chương trình đào tạo thuộc trường đã chọn.');
      return;
    }
    if (programsLoading) {
      setFormError('Đang tải chương trình đào tạo. Vui lòng đợi rồi thử lại.');
      return;
    }

    if (schoolsLoading) {
      setFormError('Đang tải danh sách trường học. Vui lòng đợi rồi thử lại.');
      return;
    }

    if (schoolsError) {
      setSchoolSyncMessage('Chưa thể xác minh trường học do không tải được danh sách. Vui lòng kiểm tra lại kết nối hoặc mở mục Quản lý trường học.');
      setSchoolSyncModalOpen(true);
      return;
    }

    const matchingSchool = schools.find((school) => String(school.id) === String(schoolId));

    if (!matchingSchool) {
      setSchoolSyncMessage('Trường đã chọn không còn trong danh sách Quản lý trường học. Hãy tải lại danh sách trường.');
      setSchoolSyncModalOpen(true);
      return;
    }
    const matchingProgram = programs.find(
      (program) => String(program.id) === String(programId)
        && Number(program.school_id) === Number(matchingSchool.id)
    );
    if (!matchingProgram) {
      setFormError('Chương trình đào tạo không thuộc trường đã chọn. Vui lòng tải lại danh sách chương trình.');
      return;
    }

    if (dobStr > todayDate) {
      showAlertModal('Ngày sinh không thể lớn hơn ngày hiện tại.', 'Ngày sinh không hợp lệ', 'danger');
      return;
    }

    if (!isAtLeastEighteen(dobStr)) {
      showAlertModal('Sinh viên phải đủ 18 tuổi mới có thể tạo hồ sơ.', 'Không đủ điều kiện tạo sinh viên', 'danger');
      return;
    }

    // 1. Kiểm tra định dạng Email khi bấm submit
    if (!emailRegex.test(emailStr)) {
      setFormError('Email không đúng định dạng. Vui lòng kiểm tra lại email thường hoặc email edu (ví dụ: student@school.edu.vn)!');
      return;
    }

    // 2. Kiểm tra định dạng CCCD khi bấm submit (đúng 12 chữ số)
    if (!cccdRegex.test(idNum)) {
      setFormError('Số CCCD không đúng định dạng. Số CCCD phải bao gồm đúng 12 chữ số!');
      return;
    }

    // 3. Kiểm tra trùng MSSV -> Hiển thị thông báo trên màn hình (không dùng alert trình duyệt)
    const isDuplicateCode = students.some(
      s => (s.student_code || s.studentCode || '').toString().trim().toLowerCase() === code.toLowerCase()
    );
    if (isDuplicateCode) {
      showAlertModal('kiểm tra lại mã số sinh viên', 'Thông báo trùng mã sinh viên');
      return;
    }

    try {
      const res = await api.createStudent({
        student_code: code,
        full_name: name,
        school_id: matchingSchool.id,
        program_id: Number(programId),
        school_name: matchingSchool.school_name,
        email: emailStr,
        date_of_birth: dobStr,
        gender: formData.gender,
        id_number: idNum,
        place_of_birth: formData.placeOfBirth,
        department: matchingProgram.program_name,
        class_name: formData.className,
        graduation_status: formData.graduationStatus
      });

      if (res && res.success) {
        setIsAddOpen(false);
        showToast('Thêm sinh viên mới vào CSDL thành công!');
        fetchStudents();
      } else {
        const msg = res.message || 'Lỗi thêm sinh viên.';
        if (
          msg.toLocaleLowerCase('vi').includes('trường học') &&
          msg.toLocaleLowerCase('vi').includes('danh sách')
        ) {
          setSchoolSyncMessage(msg);
          setSchoolSyncModalOpen(true);
        } else if (msg.includes('mã số sinh viên') || msg.toLowerCase().includes('mssv')) {
          showAlertModal('kiểm tra lại mã số sinh viên', 'Thông báo trùng mã sinh viên');
        } else if (msg.includes('đủ 18 tuổi') || msg.includes('Ngày sinh không hợp lệ')) {
          showAlertModal(msg, 'Ngày sinh không hợp lệ', 'danger');
        } else {
          setFormError(msg);
        }
      }
    } catch (err) {
      setFormError('Không thể kết nối máy chủ Backend.');
    }
  };

  const handleOpenEdit = async (student) => {
    setFormError('');
    setSelectedStudent(student);
    const availableSchools = await fetchSchools();
    const schoolPrograms = await fetchProgramsForSchool(student.school_id);
    const selectedProgram = schoolPrograms?.find((program) => Number(program.id) === Number(student.program_id));
    setFormData({
      studentCode: student.student_code || student.studentCode,
      fullName: student.full_name || student.fullName,
      schoolId: String(student.school_id || ''),
      programId: student.program_id ? String(student.program_id) : '',
      schoolName: student.school_name || student.schoolName || '',
      email: student.email,
      dob: formatDateForInput(student.date_of_birth || student.dob),
      gender: student.gender || 'Nam',
      idNumber: student.id_number || student.idNumber || '',
      placeOfBirth: student.place_of_birth || student.placeOfBirth || '',
      department: selectedProgram?.program_name || student.department || '',
      className: student.class_name || student.className || '',
      graduationStatus: student.graduation_status || student.graduationStatus || 'eligible'
    });
    if (!availableSchools?.some((school) => Number(school.id) === Number(student.school_id))) {
      setSchoolsError('Trường của sinh viên không còn trong danh sách trường đang quản lý.');
    }
    if (schoolPrograms && student.program_id && !schoolPrograms.some((program) => Number(program.id) === Number(student.program_id))) {
      setProgramsError('Chương trình của sinh viên không thuộc trường đã chọn.');
    }
    setIsEditOpen(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent) return;
    setFormError('');

    const emailStr = (formData.email || '').trim();
    const idNum = (formData.idNumber || '').trim();

    if (!emailStr || !idNum) {
      setFormError('Vui lòng nhập đầy đủ email và số CCCD!');
      return;
    }

    const code = (formData.studentCode || '').trim();
    const dobStr = (formData.dob || '').trim();
    if (!isCertificateIssued && (!code || !formData.fullName.trim() || !dobStr)) {
      setFormError('Vui lòng nhập đầy đủ MSSV, Họ tên, Email, Ngày sinh và Số CCCD!');
      return;
    }
    if (!isCertificateIssued && (!formData.schoolId || !formData.programId)) {
      setFormError('Vui lòng chọn trường và chương trình đào tạo tương ứng.');
      return;
    }
    const selectedProgram = !isCertificateIssued
      ? programs.find((program) => String(program.id) === String(formData.programId)
        && Number(program.school_id) === Number(formData.schoolId))
      : null;
    if (!isCertificateIssued && !selectedProgram) {
      setFormError('Chương trình đào tạo không thuộc trường đã chọn. Vui lòng tải lại danh sách chương trình.');
      return;
    }

    if (!isCertificateIssued && dobStr > todayDate) {
      showAlertModal('Ngày sinh không thể lớn hơn ngày hiện tại.', 'Ngày sinh không hợp lệ', 'danger');
      return;
    }

    if (!isCertificateIssued && !isAtLeastEighteen(dobStr)) {
      showAlertModal('Sinh viên phải đủ 18 tuổi mới có thể cập nhật hồ sơ.', 'Không đủ điều kiện cập nhật sinh viên', 'danger');
      return;
    }

    // 1. Kiểm tra Email format
    if (!emailRegex.test(emailStr)) {
      setFormError('Email không đúng định dạng email thường hoặc email edu (ví dụ: student@school.edu.vn)!');
      return;
    }

    // 2. Kiểm tra CCCD format (12 chữ số)
    if (!cccdRegex.test(idNum)) {
      setFormError('Số CCCD không đủ 12 chữ số hoặc không đúng định dạng CCCD!');
      return;
    }

    // 3. Kiểm tra trùng MSSV với sinh viên khác -> Hiển thị thông báo trên màn hình
    const isDuplicateCode = !isCertificateIssued && students.some(
      s => s.id !== selectedStudent.id && (s.student_code || s.studentCode || '').toString().trim().toLowerCase() === code.toLowerCase()
    );
    if (isDuplicateCode) {
      showAlertModal('kiểm tra lại mã số sinh viên', 'Thông báo trùng mã sinh viên');
      return;
    }

    try {
      const updateData = isCertificateIssued
        ? { email: emailStr, id_number: idNum }
        : {
          student_code: code,
          full_name: formData.fullName.trim(),
          school_id: Number(formData.schoolId),
          program_id: Number(formData.programId),
          school_name: (formData.schoolName || '').trim(),
          email: emailStr,
          date_of_birth: dobStr,
          gender: formData.gender,
          id_number: idNum,
          place_of_birth: formData.placeOfBirth,
          department: selectedProgram.program_name,
          class_name: formData.className,
          graduation_status: formData.graduationStatus
        };
      const res = await api.updateStudent(selectedStudent.id, updateData);

      if (res && res.success) {
        setIsEditOpen(false);
        showToast('Cập nhật thông tin sinh viên thành công!');
        fetchStudents();
      } else {
        const msg = res.message || 'Lỗi cập nhật sinh viên.';
        if (msg.includes('mã số sinh viên') || msg.toLowerCase().includes('mssv')) {
          showAlertModal('kiểm tra lại mã số sinh viên', 'Thông báo trùng mã sinh viên');
        } else if (msg.includes('đủ 18 tuổi') || msg.includes('Ngày sinh không hợp lệ')) {
          showAlertModal(msg, 'Ngày sinh không hợp lệ', 'danger');
        } else {
          setFormError(msg);
        }
      }
    } catch (err) {
      setFormError('Không thể kết nối đến máy chủ Backend.');
    }
  };

  const handleImportSchoolChange = (schoolId) => {
    setImportSchoolId(schoolId);
    setImportProgramId('');
    fetchProgramsForSchool(schoolId);
  };

  const handleImportFileChange = async (event) => {
    const file = event.target.files?.[0];
    setImportRows([]);
    setImportFileName('');
    setImportResult('');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setImportResult('Tệp vượt quá dung lượng tối đa 10MB.');
      event.target.value = '';
      return;
    }

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error('Tệp không có trang tính để nhập.');
      const sourceRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '', raw: true });
      if (!sourceRows.length) throw new Error('Tệp không có dữ liệu sinh viên.');

      const rows = sourceRows.map((row, index) => {
        const statusText = normalizeHeader(readImportField(row, ['graduation_status', 'trạng thái tốt nghiệp', 'trạng thái']));
        const graduationStatus = ['issued', 'eligible', 'studying', 'suspended'].includes(statusText)
          ? statusText
          : statusText.includes('tam dung') ? 'suspended'
            : statusText.includes('dang theo hoc') ? 'studying'
              : statusText.includes('da cap bang') ? 'issued' : 'eligible';
        const idNumber = String(readImportField(row, ['id_number', 'cccd', 'số cccd', 'số căn cước']) || '').trim();
        return {
          rowNumber: index + 2,
          student_code: String(readImportField(row, ['student_code', 'mssv', 'mã sinh viên', 'mã số sinh viên']) || '').trim(),
          full_name: String(readImportField(row, ['full_name', 'họ và tên', 'họ tên', 'tên sinh viên']) || '').trim(),
          email: String(readImportField(row, ['email', 'email sinh viên']) || '').trim(),
          date_of_birth: normalizeImportDate(readImportField(row, ['date_of_birth', 'ngày sinh'])),
          gender: String(readImportField(row, ['gender', 'giới tính']) || 'Nam').trim(),
          id_number: /^\d+$/.test(idNumber) ? idNumber.padStart(12, '0') : idNumber,
          place_of_birth: String(readImportField(row, ['place_of_birth', 'nơi sinh']) || '').trim(),
          department: String(readImportField(row, ['department', 'khoa', 'ngành', 'khoa ngành']) || '').trim(),
          class_name: String(readImportField(row, ['class_name', 'lớp', 'lớp học']) || '').trim(),
          graduation_status: graduationStatus
        };
      });
      setImportRows(rows);
      setImportFileName(file.name);
      setImportResult(`Đã đọc ${rows.length} dòng. Chọn trường và chương trình trước khi xử lý.`);
    } catch (error) {
      setImportResult(error.message || 'Không thể đọc nội dung tệp.');
    } finally {
      event.target.value = '';
    }
  };

  const handleProcessImport = async () => {
    const selectedSchool = schools.find((school) => String(school.id) === String(importSchoolId));
    const selectedProgram = programs.find((program) => String(program.id) === String(importProgramId));
    if (!selectedSchool || !selectedProgram) {
      setImportResult('Vui lòng chọn trường và chương trình đào tạo thuộc trường đó.');
      return;
    }
    if (!importRows.length) {
      setImportResult('Vui lòng chọn tệp Excel hoặc CSV có dữ liệu.');
      return;
    }

    setImportProcessing(true);
    setImportResult('Đang kiểm tra và nhập từng hồ sơ...');
    let importedCount = 0;
    const failedRows = [];
    for (const row of importRows) {
      try {
        const response = await api.createStudent({
          student_code: row.student_code,
          full_name: row.full_name,
          school_id: selectedSchool.id,
          program_id: Number(selectedProgram.id),
          school_name: selectedSchool.school_name,
          email: row.email,
          date_of_birth: row.date_of_birth,
          gender: row.gender,
          id_number: row.id_number,
          place_of_birth: row.place_of_birth,
          department: row.department || selectedProgram.program_name,
          class_name: row.class_name,
          graduation_status: row.graduation_status
        });
        if (response?.success) importedCount += 1;
        else failedRows.push({ ...row, error: response?.message || 'Không thể tạo hồ sơ.' });
      } catch (error) {
        failedRows.push({ ...row, error: error.message || 'Không thể kết nối máy chủ.' });
      }
    }
    setImportRows(failedRows);
    setImportResult(`Đã nhập ${importedCount} hồ sơ; ${failedRows.length} dòng không thành công.`);
    if (importedCount) fetchStudents();
    setImportProcessing(false);
  };

  const handleOpenView = (student) => {
    setSelectedStudent(student);
    setIsViewOpen(true);
  };

  const handleOpenDelete = (student) => {
    setSelectedStudent(student);
    setIsDeleteOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!selectedStudent) return;
    try {
      const res = await api.deleteStudent(selectedStudent.id);
      if (res && res.success) {
        setIsDeleteOpen(false);
        showToast(`Đã xóa sinh viên khỏi danh sách`);
        fetchStudents();
      } else {
        alert(res.message || 'Lỗi xóa sinh viên.');
      }
    } catch (err) {
      alert('Không thể kết nối đến máy chủ Backend.');
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'issued':
        return <span className="sd-badge green">Đã cấp bằng</span>;
      case 'eligible':
        return <span className="sd-badge orange">Đủ điều kiện tốt nghiệp</span>;
      case 'studying':
        return <span className="sd-badge purple">Đang theo học</span>;
      case 'suspended':
        return <span className="sd-badge red">Tạm dừng học</span>;
      default:
        return <span className="sd-badge gray">Không xác định</span>;
    }
  };

  return (
    <div className="sd-view">
      <div className="sd-page-header">
        <div className="sd-page-title-area">
          <h2>Quản lý sinh viên</h2>
          <p>Danh sách sinh viên và trạng thái xét duyệt cấp văn bằng </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="sd-btn-secondary" onClick={handleOpenImport}>
            <FaFileUpload /> Import Excel
          </button>
          <button className="sd-btn-primary" onClick={handleOpenAdd}>
            <FaPlus /> Thêm sinh viên
          </button>
        </div>
      </div>

      <div className="sd-data-card">
        <div className="sd-filter-bar">
          <div className="sd-filter-left">
            <div className="sd-search-box">
              <FaSearch className="sd-search-icon" />
              <input 
                type="text" 
                className="sd-search-input" 
                placeholder="Tìm theo tên, MSSV, Email..." 
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <select
              className="sd-select"
              value={schoolFilter}
              onChange={(e) => {
                setSchoolFilter(e.target.value);
                setPage(1);
              }}
              disabled={schoolsLoading || isSchoolUser}
              aria-label="Lọc sinh viên theo trường"
            >
              {!isSchoolUser && <option value="">Tất cả trường</option>}
              {isSchoolUser && !schools.length && (
                <option value="">{schoolsLoading ? 'Đang tải trường...' : 'Chưa liên kết trường'}</option>
              )}
              {schools.map((school) => (
                <option key={school.id} value={school.id}>{school.school_name}</option>
              ))}
            </select>
            <select className="sd-select" value={deptFilter} onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}>
              <option value="">Tất cả khoa</option>
              <option value="Công nghệ thông tin">Công nghệ thông tin</option>
              <option value="Khoa học máy tính">Khoa học máy tính</option>
              <option value="Kỹ thuật phần mềm">Kỹ thuật phần mềm</option>
            </select>
            <select className="sd-select" value={statusFilter} onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}>
              <option value="">Tất cả trạng thái tốt nghiệp</option>
              <option value="issued">Đã cấp bằng</option>
              <option value="eligible">Đủ điều kiện</option>
              <option value="studying">Đang theo học</option>
            </select>
          </div>
        </div>
        {schoolsError && (
          <div role="alert" style={{ padding: '0 16px 12px', color: '#b91c1c', fontSize: '13px' }}>
            {schoolsError}
          </div>
        )}

        <div className="sd-table-container">
          <table className="sd-table">
            <thead>
              <tr>
                <th>MSSV</th>
                <th>Họ và tên</th>
                <th>Trường / Cơ sở</th>
                <th>Email</th>
                <th>Khoa / Ngành</th>
                <th>Lớp</th>
                <th>Trạng thái tốt nghiệp</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                    <FaSpinner className="fa-spin" style={{ marginRight: '8px' }} /> Đang tải dữ liệu sinh viên...
                  </td>
                </tr>
              ) : students.length > 0 ? (
                students.map(student => (
                  <tr key={student.id}>
                    <td className="sd-td-bold">{student.student_code || student.studentCode}</td>
                    <td className="sd-td-bold">{student.full_name || student.fullName}</td>
                    <td>{student.school_name || student.schoolName || '—'}</td>
                    <td>{student.email}</td>
                    <td>{student.department}</td>
                    <td>{student.class_name || student.className}</td>
                    <td>{getStatusBadge(student.graduation_status || student.graduationStatus)}</td>
                    <td className="sd-actions">
                      <button className="sd-action-btn" title="Xem chi tiết" onClick={() => handleOpenView(student)}>
                        <FaEye />
                      </button>
                      <button className="sd-action-btn" title="Chỉnh sửa" onClick={() => handleOpenEdit(student)}>
                        <FaEdit />
                      </button>
                      <button className="sd-action-btn" title="Xóa" style={{color: '#ef4444'}} onClick={() => handleOpenDelete(student)}>
                        <FaTrash />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                    Không tìm thấy sinh viên phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={totalStudents} limit={PAGE_SIZE} onPageChange={setPage} />
      </div>

      {/* ── CREATE STUDENT MODAL ── */}
      {isAddOpen && (
        <div className="sd-modal-overlay">
          <div className="sd-modal large">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaUserGraduate /></div>
                <h3>Thêm sinh viên mới</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsAddOpen(false)}><FaTimes /></button>
            </div>
            <form onSubmit={handleAddSubmit}>
              <div className="sd-modal-body">
                {formError && (
                  <div style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fca5a5',
                    color: '#991b1b',
                    padding: '12px 16px',
                    borderRadius: '8px',
                    fontSize: '13.5px',
                    fontWeight: '600',
                    marginBottom: '16px'
                  }}>
                    ⚠️ {formError}
                  </div>
                )}
                <div className="sd-form-grid">
                  <div className="sd-form-group">
                    <label>MSSV *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      placeholder="Ví dụ: 20201123"
                      value={formData.studentCode} 
                      onChange={(e) => setFormData({...formData, studentCode: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Họ và tên *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      placeholder="Ví dụ: Nguyễn Văn A"
                      value={formData.fullName} 
                      onChange={(e) => setFormData({...formData, fullName: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Trường / Cơ sở đào tạo *</label>
                    <select
                      className="sd-input"
                      required
                      value={formData.schoolId}
                      disabled={schoolsLoading || isSchoolUser}
                      onChange={(e) => handleSchoolChange(e.target.value)}
                    >
                      <option value="">{schoolsLoading ? 'Đang tải trường học...' : 'Chọn trường học'}</option>
                      {schools.map((school) => (
                        <option key={school.id} value={school.id}>{school.school_name}</option>
                      ))}
                    </select>
                    {schoolsError && (
                      <span style={{ color: '#b45309', fontSize: '12px', marginTop: '4px' }}>
                        {schoolsError}
                      </span>
                    )}
                  </div>
                  <div className="sd-form-group">
                    <label>Chương trình đào tạo *</label>
                    <select
                      className="sd-input"
                      required
                      value={formData.programId}
                      disabled={!formData.schoolId || programsLoading}
                      onChange={(e) => handleProgramChange(e.target.value)}
                    >
                      <option value="">{programsLoading ? 'Đang tải chương trình...' : 'Chọn chương trình đào tạo'}</option>
                      {programs.map((program) => (
                        <option key={program.id} value={program.id}>{program.program_name} ({program.program_code})</option>
                      ))}
                    </select>
                    {programsError && <span role="alert" style={{ color: '#b91c1c', fontSize: '12px' }}>{programsError}</span>}
                  </div>
                  <div className="sd-form-group">
                    <label>Email sinh viên *</label>
                    <input 
                      type="email" 
                      className="sd-input" 
                      required 
                      placeholder="an@school.edu.vn"
                      value={formData.email} 
                      onChange={(e) => setFormData({...formData, email: e.target.value})} 
                      style={{ borderColor: isEmailInvalid ? '#ef4444' : undefined }}
                    />
                    {isEmailInvalid && (
                      <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                        ⚠️ Email không đúng định dạng (email thường hoặc email edu)
                      </span>
                    )}
                  </div>
                  <div className="sd-form-group">
                    <label>Ngày sinh *</label>
                    <input 
                      type="date" 
                      className="sd-input" 
                      required
                      max={todayDate}
                      value={formData.dob} 
                      onChange={(e) => setFormData({...formData, dob: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Giới tính</label>
                    <select className="sd-input" value={formData.gender} onChange={(e) => setFormData({...formData, gender: e.target.value})}>
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Nơi sinh</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      placeholder="Ví dụ: Hà Nội"
                      value={formData.placeOfBirth} 
                      onChange={(e) => setFormData({...formData, placeOfBirth: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Số CCCD (12 chữ số) *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      maxLength={12}
                      placeholder="Ví dụ: 001200001234"
                      value={formData.idNumber} 
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '');
                        setFormData({...formData, idNumber: val});
                      }} 
                      style={{ borderColor: isCccdInvalid ? '#ef4444' : undefined }}
                    />
                    {isCccdInvalid && (
                      <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                        ⚠️ Số CCCD phải bao gồm đúng 12 chữ số (hiện tại: {formData.idNumber.trim().length}/12)
                      </span>
                    )}
                  </div>
                  <div className="sd-form-group">
                    <label>Ngành theo chương trình đào tạo *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      readOnly
                      placeholder="Tự động điền theo chương trình đào tạo"
                      value={formData.department} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Lớp học</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      placeholder="Ví dụ: CNTT-01 K65"
                      value={formData.className} 
                      onChange={(e) => setFormData({...formData, className: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group full-width">
                    <label>Trạng thái xét tốt nghiệp</label>
                    <select className="sd-input" value={formData.graduationStatus} onChange={(e) => setFormData({...formData, graduationStatus: e.target.value})}>
                      <option value="eligible">Đủ điều kiện cấp bằng</option>
                      <option value="issued">Đã được cấp bằng</option>
                      <option value="studying">Đang theo học</option>
                      <option value="suspended">Tạm dừng học</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="sd-modal-footer">
                <button type="button" className="sd-btn-secondary" onClick={() => setIsAddOpen(false)}>Hủy</button>
                <button type="submit" className="sd-btn-primary">Tạo sinh viên mới</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── BATCH IMPORT MODAL ── */}
      {isImportOpen && (
        <div className="sd-modal-overlay">
          <div className="sd-modal">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaFileUpload /></div>
                <h3>Import danh sách sinh viên hàng loạt</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsImportOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body">
              <div className="sd-chart-placeholder" style={{ height: '180px', flexDirection: 'column', gap: '12px', cursor: 'pointer' }}>
                <FaFileUpload style={{ fontSize: '36px', color: '#0f4cf5' }} />
                <label style={{ cursor: 'pointer' }}>
                  Chọn tệp Excel / CSV
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportFileChange}
                    style={{ display: 'block', marginTop: '8px' }}
                  />
                </label>
                <span style={{ fontSize: '11px', color: '#94a3b8' }}>Dung lượng tối đa 10MB (Theo biểu mẫu chuẩn nhà trường)</span>
              </div>
              <div className="sd-form-grid" style={{ marginTop: '16px' }}>
                <div className="sd-form-group">
                  <label>Trường học *</label>
                  <select
                    className="sd-input"
                    value={importSchoolId}
                    disabled={schoolsLoading || isSchoolUser}
                    onChange={(e) => handleImportSchoolChange(e.target.value)}
                  >
                    <option value="">Chọn trường học</option>
                    {schools.map((school) => (
                      <option key={school.id} value={school.id}>{school.school_name}</option>
                    ))}
                  </select>
                </div>
                <div className="sd-form-group">
                  <label>Chương trình đào tạo *</label>
                  <select
                    className="sd-input"
                    value={importProgramId}
                    disabled={!importSchoolId || programsLoading}
                    onChange={(e) => setImportProgramId(e.target.value)}
                  >
                    <option value="">Chọn chương trình đào tạo</option>
                    {programs.map((program) => (
                      <option key={program.id} value={program.id}>{program.program_name} ({program.program_code})</option>
                    ))}
                  </select>
                </div>
              </div>
              {importFileName && <p style={{ marginTop: '10px' }}>Tệp: {importFileName}. Số dòng còn chờ xử lý: {importRows.length}</p>}
              {importResult && <p role="status" style={{ marginTop: '10px', color: '#334155' }}>{importResult}</p>}
              {importRows.some((row) => row.error) && (
                <div role="alert" style={{ maxHeight: '140px', overflow: 'auto', color: '#b91c1c', fontSize: '12px' }}>
                  {importRows.filter((row) => row.error).map((row) => (
                    <div key={row.rowNumber}>Dòng {row.rowNumber}: {row.error}</div>
                  ))}
                </div>
              )}
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" disabled={importProcessing} onClick={() => setIsImportOpen(false)}>Hủy</button>
              <button className="sd-btn-primary" disabled={importProcessing || !importRows.length} onClick={handleProcessImport}>
                {importProcessing ? 'Đang nhập...' : 'Tải lên & Xử lý'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT STUDENT MODAL ── */}
      {isEditOpen && selectedStudent && (
        <div className="sd-modal-overlay">
          <div className="sd-modal large">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaEdit /></div>
                <h3>Sửa thông tin sinh viên {selectedStudent.student_code || selectedStudent.studentCode}</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsEditOpen(false)}><FaTimes /></button>
            </div>
            <form onSubmit={handleEditSubmit}>
              <div className="sd-modal-body">
                {formError && (
                  <div style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fca5a5',
                    color: '#991b1b',
                    padding: '12px 16px',
                    borderRadius: '8px',
                    fontSize: '13.5px',
                    fontWeight: '600',
                    marginBottom: '16px'
                  }}>
                    ⚠️ {formError}
                  </div>
                )}
                <div className="sd-form-grid">
                  <div className="sd-form-group">
                    <label>MSSV *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      disabled={isCertificateIssued}
                      value={formData.studentCode} 
                      onChange={(e) => setFormData({...formData, studentCode: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Họ và tên *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      disabled={isCertificateIssued}
                      value={formData.fullName} 
                      onChange={(e) => setFormData({...formData, fullName: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Trường / Cơ sở đào tạo</label>
                    <select
                      className="sd-input"
                      value={formData.schoolId}
                      disabled={isCertificateIssued || schoolsLoading || isSchoolUser}
                      onChange={(e) => handleSchoolChange(e.target.value)}
                    >
                      <option value="">Chọn trường học</option>
                      {schools.map((school) => (
                        <option key={school.id} value={school.id}>{school.school_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Chương trình đào tạo *</label>
                    <select
                      className="sd-input"
                      required={!isCertificateIssued}
                      value={formData.programId}
                      disabled={isCertificateIssued || !formData.schoolId || programsLoading}
                      onChange={(e) => handleProgramChange(e.target.value)}
                    >
                      <option value="">Chọn chương trình đào tạo</option>
                      {programs.map((program) => (
                        <option key={program.id} value={program.id}>{program.program_name} ({program.program_code})</option>
                      ))}
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Email sinh viên *</label>
                    <input 
                      type="email" 
                      className="sd-input" 
                      required 
                      value={formData.email} 
                      onChange={(e) => setFormData({...formData, email: e.target.value})} 
                      style={{ borderColor: isEmailInvalid ? '#ef4444' : undefined }}
                    />
                    {isEmailInvalid && (
                      <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                        ⚠️ Email không đúng định dạng (email thường hoặc email edu)
                      </span>
                    )}
                  </div>
                  <div className="sd-form-group">
                    <label>Ngày sinh</label>
                    <input 
                      type="date" 
                      className="sd-input" 
                      disabled={isCertificateIssued}
                      value={formData.dob} 
                      onChange={(e) => setFormData({...formData, dob: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Giới tính</label>
                    <select className="sd-input" disabled={isCertificateIssued} value={formData.gender} onChange={(e) => setFormData({...formData, gender: e.target.value})}>
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Nơi sinh</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      disabled={isCertificateIssued}
                      value={formData.placeOfBirth} 
                      onChange={(e) => setFormData({...formData, placeOfBirth: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Số CCCD (12 chữ số) *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      maxLength={12}
                      value={formData.idNumber} 
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '');
                        setFormData({...formData, idNumber: val});
                      }} 
                      style={{ borderColor: isCccdInvalid ? '#ef4444' : undefined }}
                    />
                    {isCccdInvalid && (
                      <span style={{ color: '#ef4444', fontSize: '12px', marginTop: '4px', fontWeight: '500' }}>
                        ⚠️ Số CCCD phải bao gồm đúng 12 chữ số (hiện tại: {formData.idNumber.trim().length}/12)
                      </span>
                    )}
                  </div>
                  <div className="sd-form-group">
                    <label>Ngành theo chương trình đào tạo *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required={!isCertificateIssued}
                      readOnly
                      disabled={isCertificateIssued}
                      placeholder="Tự động điền theo chương trình đào tạo"
                      value={formData.department} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Lớp học</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      disabled={isCertificateIssued}
                      value={formData.className} 
                      onChange={(e) => setFormData({...formData, className: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group full-width">
                    <label>Trạng thái xét tốt nghiệp</label>
                    <select className="sd-input" disabled={isCertificateIssued} value={formData.graduationStatus} onChange={(e) => setFormData({...formData, graduationStatus: e.target.value})}>
                      <option value="eligible">Đủ điều kiện cấp bằng</option>
                      <option value="issued">Đã được cấp bằng</option>
                      <option value="studying">Đang theo học</option>
                      <option value="suspended">Tạm dừng học</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="sd-modal-footer">
                <button type="button" className="sd-btn-secondary" onClick={() => setIsEditOpen(false)}>Hủy</button>
                <button type="submit" className="sd-btn-primary">Lưu thay đổi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── VIEW STUDENT DETAIL MODAL ── */}
      {isViewOpen && selectedStudent && (
        <div className="sd-modal-overlay">
          <div className="sd-modal">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaUserGraduate /></div>
                <h3>Hồ sơ sinh viên chi tiết</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsViewOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body">
              <div className="sd-detail-card">
                <div className="sd-detail-grid">
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">MSSV:</span>
                    <span className="sd-detail-value">{selectedStudent.student_code || selectedStudent.studentCode}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Họ và tên:</span>
                    <span className="sd-detail-value">{selectedStudent.full_name || selectedStudent.fullName}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Trường học:</span>
                    <span className="sd-detail-value">{selectedStudent.school_name || selectedStudent.schoolName || '—'}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Chương trình đào tạo:</span>
                    <span className="sd-detail-value">{selectedStudent.program_name || 'Chưa gán chương trình'}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Email:</span>
                    <span className="sd-detail-value">{selectedStudent.email}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Ngày sinh:</span>
                    <span className="sd-detail-value">{formatDateDisplay(selectedStudent.date_of_birth || selectedStudent.dob)} ({selectedStudent.gender || 'Nam'})</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Nơi sinh:</span>
                    <span className="sd-detail-value">{selectedStudent.place_of_birth || selectedStudent.placeOfBirth || 'Chưa cập nhật'}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Khoa/Ngành:</span>
                    <span className="sd-detail-value">{selectedStudent.department}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Lớp sinh hoạt:</span>
                    <span className="sd-detail-value">{selectedStudent.class_name || selectedStudent.className}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Số CCCD:</span>
                    <span className="sd-detail-value">{selectedStudent.id_number || selectedStudent.idNumber}</span>
                  </div>
                  <div className="sd-detail-item">
                    <span className="sd-detail-label">Trạng thái:</span>
                    <span className="sd-detail-value">{getStatusBadge(selectedStudent.graduation_status || selectedStudent.graduationStatus)}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" onClick={() => setIsViewOpen(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE MODAL ── */}
      {isDeleteOpen && selectedStudent && (
        <div className="sd-modal-overlay">
          <div className="sd-modal">
            <div className="sd-modal-header" style={{ backgroundColor: '#fef2f2' }}>
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge" style={{ background: '#fee2e2', color: '#ef4444' }}><FaTrash /></div>
                <h3 style={{ color: '#991b1b' }}>Xóa hồ sơ sinh viên</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsDeleteOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body">
              <p style={{ fontSize: '14px', color: '#334155' }}>
                Bạn có chắc chắn muốn xóa hồ sơ sinh viên <strong>{selectedStudent.full_name || selectedStudent.fullName}</strong> (MSSV: {selectedStudent.student_code || selectedStudent.studentCode}) khỏi hệ thống? 
              </p>
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" onClick={() => setIsDeleteOpen(false)}>Hủy</button>
              <button className="sd-btn-danger" onClick={handleDeleteConfirm}>Xác nhận Xóa</button>
            </div>
          </div>
        </div>
      )}

      {/* ── CUSTOM ON-SCREEN ALERT MODAL (Thay thế alert trình duyệt) ── */}
      {alertModal.open && (
        <div className="sd-modal-overlay" style={{ zIndex: 4000 }}>
          <div className="sd-modal" style={{ maxWidth: '420px', padding: '24px', textAlign: 'center' }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: alertModal.type === 'danger' ? '#fef2f2' : '#fffbeb',
              color: alertModal.type === 'danger' ? '#ef4444' : '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              margin: '0 auto 16px'
            }}>
              ⚠️
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', marginBottom: '10px' }}>
              {alertModal.title}
            </h3>
            <p style={{ fontSize: '15px', color: '#334155', marginBottom: '24px', fontWeight: '600', lineHeight: '1.5' }}>
              {alertModal.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button 
                type="button"
                className="sd-btn-primary" 
                style={{ minWidth: '120px', justifyContent: 'center' }}
                onClick={() => setAlertModal({ ...alertModal, open: false })}
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}

      {schoolSyncModalOpen && (
        <div className="sd-modal-overlay" style={{ zIndex: 4100 }}>
          <div className="sd-modal" style={{ maxWidth: '480px', padding: '24px', textAlign: 'center' }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: '#fffbeb',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              margin: '0 auto 16px'
            }}>
              ⚠️
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', marginBottom: '10px' }}>
              Trường học chưa đúng
            </h3>
            <p style={{ fontSize: '15px', color: '#334155', marginBottom: '24px', fontWeight: '600', lineHeight: '1.5' }}>
              {schoolSyncMessage}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {onNavigate && currentUser?.role === 'admin' && (
                <button
                  type="button"
                  className="sd-btn-primary"
                  onClick={() => {
                    setSchoolSyncModalOpen(false);
                    setIsAddOpen(false);
                    onNavigate('schools');
                  }}
                >
                  Quản lý trường học
                </button>
              )}
              <button
                type="button"
                className="sd-btn-secondary"
                onClick={() => setSchoolSyncModalOpen(false)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="sd-toast success">
          <FaCheck /> {toastMessage}
        </div>
      )}
    </div>
  );
};

export default SchoolStudents;
