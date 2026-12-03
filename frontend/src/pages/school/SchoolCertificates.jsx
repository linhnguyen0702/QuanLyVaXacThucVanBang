import React, { useState, useEffect, useCallback } from 'react';
import { 
  FaPlus, FaSearch, FaEye, FaEdit, FaTrash, FaQrcode, 
  FaTimes, FaCertificate, FaDownload, FaCheck, FaExclamationTriangle, FaSpinner
} from 'react-icons/fa';
import { api } from '../../services/api';
import CertificateDiplomaPreview from '../../components/CertificateDiplomaPreview';
import CertificateBlockchainInfo from '../../components/CertificateBlockchainInfo';
import { formatDateForInput, formatDateDisplay, getTodayDateInput } from '../../utils/dateUtils';
import { downloadCertificatePdf } from '../../utils/downloadCertificatePdf';
import Pagination from '../../components/Pagination/Pagination';

const PAGE_SIZE = 10;

const getClassificationForGpa = (gpa) => {
  if (gpa >= 3.6) return 'Xuất sắc';
  if (gpa >= 3.2) return 'Giỏi';
  if (gpa >= 2.5) return 'Khá';
  if (gpa >= 2.0) return 'Trung bình';
  return null;
};

const normalizeText = (value) => (value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch (error) {
    return null;
  }
};

const getGpaValidationMessage = (gpaValue, classification) => {
  if (!gpaValue) return null;

  const gpa = Number(gpaValue);
  if (!/^\d+(?:\.\d{1,2})?$/.test(gpaValue) || !Number.isFinite(gpa) || gpa < 2 || gpa > 4) {
    return 'GPA phải nằm trong khoảng từ 2.00 đến 4.00 và có tối đa 2 chữ số thập phân.';
  }

  const expectedClassification = getClassificationForGpa(gpa);
  if (classification !== expectedClassification) {
    return `GPA ${gpaValue} tương ứng với xếp loại "${expectedClassification}". Vui lòng kiểm tra lại điểm hoặc xếp loại.`;
  }

  return null;
};

const SchoolCertificates = () => {
  const currentUser = getStoredUser();
  const isSchoolUser = currentUser?.role === 'school';
  const [certificates, setCertificates] = useState([]);
  const [schools, setSchools] = useState([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const [schoolsError, setSchoolsError] = useState('');
  const [totalCertificates, setTotalCertificates] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [degreeFilter, setDegreeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modals state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false); // Modal XÓA (văn bằng chưa đẩy lên Blockchain)
  const [isRevokeOpen, setIsRevokeOpen] = useState(false); // Modal THU HỒI (văn bằng đã xác thực Blockchain)

  const [selectedCert, setSelectedCert] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [alertModal, setAlertModal] = useState({ open: false, title: '', message: '', type: 'warning' });

  // Danh sách sinh viên lấy từ trang Sinh viên
  const [studentList, setStudentList] = useState([]);

  // Form inputs for Create / Edit (Không cho nhập sẵn ngành đào tạo, số quyết định, gpa)
  const initialFormData = {
    code: '',
    studentId: '',
    studentName: '',
    studentCode: '',
    major: '', // Rỗng theo yêu cầu (không nhập sẵn ngành đào tạo)
    degreeType: 'Đại học',
    educationMode: 'Chính quy',
    gpa: '', // Rỗng theo yêu cầu (không nhập sẵn gpa)
    classification: 'Giỏi',
    issueDate: getTodayDateInput(),
    decisionNumber: '', // Rỗng theo yêu cầu (không nhập sẵn số quyết định)
    status: 'pending'
  };

  const [formData, setFormData] = useState(initialFormData);
  const formStudent = studentList.find(
    (student) => String(student.student_code || student.studentCode || '').trim().toLowerCase()
      === String(formData.studentCode || '').trim().toLowerCase()
  );
  const [revokeReason, setRevokeReason] = useState('');

  // Kiểm tra văn bằng đã được đẩy lên / xác thực trên Blockchain hay chưa
  const isBlockchainAnchored = (cert) => {
    if (!cert) return false;
    return cert.status === 'issued' || Boolean(cert.blockchain_tx_hash);
  };

  // Nạp danh sách sinh viên từ trang sinh viên
  const fetchStudents = useCallback(async () => {
    try {
      const res = await api.getStudents();
      if (res && res.success) {
        setStudentList(res.students || []);
      }
    } catch (err) {
      console.error('Error fetching students list:', err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const fetchSchools = async () => {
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
        if (active) {
          setSchools(availableSchools);
          if (isSchoolUser && availableSchools[0]) {
            setSchoolFilter(String(availableSchools[0].id));
          } else if (isSchoolUser) {
            setSchoolsError('Tài khoản chưa được liên kết với trường học.');
          }
        }
      } catch (error) {
        if (active) setSchoolsError(error.message || 'Không thể tải danh sách trường học.');
      } finally {
        if (active) setSchoolsLoading(false);
      }
    };
    fetchSchools();
    return () => { active = false; };
  }, [currentUser?.id, isSchoolUser]);

  // Fetch certificates from Backend Database
  const fetchCertificates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCertificates({
        search: searchQuery,
        school_id: schoolFilter,
        degree_type: degreeFilter,
        status: statusFilter,
        page,
        limit: PAGE_SIZE
      });
      if (res && res.success) {
        setCertificates(res.certificates || []);
        setTotalCertificates(res.total || 0);
      }
    } catch (err) {
      console.error('Error fetching certificates:', err);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, schoolFilter, degreeFilter, statusFilter, page]);

  useEffect(() => {
    fetchCertificates();
    fetchStudents();
  }, [fetchCertificates, fetchStudents]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const handleDownloadCertificate = async () => {
    try {
      await downloadCertificatePdf(selectedCert);
    } catch (error) {
      console.error('Failed to download certificate PDF:', error);
      showToast(error.message || 'Không thể tạo PDF văn bằng.');
    }
  };

  // Xử lý thay đổi GPA và tự gợi ý / phân loại xếp loại tốt nghiệp
  const handleGpaChange = (val) => {
    const num = parseFloat(val);
    let autoClass = formData.classification;
    if (!isNaN(num)) {
      if (num >= 3.6) autoClass = 'Xuất sắc';
      else if (num >= 3.2) autoClass = 'Giỏi';
      else if (num >= 2.5) autoClass = 'Khá';
      else if (num >= 2.0) autoClass = 'Trung bình';
    }
    setFormData(prev => ({
      ...prev,
      gpa: val,
      classification: autoClass
    }));
  };

  // Open Create Modal (Reset form sạch, không có dữ liệu nhập sẵn)
  const handleOpenAdd = () => {
    setFormError('');
    fetchStudents();
    setFormData({
      ...initialFormData,
      issueDate: getTodayDateInput()
    });
    setIsAddOpen(true);
  };

  // Handle Create Submit
  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const certCode = (formData.code || '').trim();
    const stCode = (formData.studentCode || '').trim();
    const stName = (formData.studentName || '').trim();
    const major = (formData.major || '').trim();
    const decisionNumber = (formData.decisionNumber || '').trim();
    const gpaValue = (formData.gpa || '').trim();

    if (!certCode) {
      setFormError('Vui lòng nhập Số hiệu văn bằng!');
      return;
    }
    if (!stCode) {
      setFormError('Vui lòng nhập Mã số sinh viên (MSSV)!');
      return;
    }
    if (!stName) {
      setFormError('Vui lòng nhập Họ và tên sinh viên!');
      return;
    }
    if (!major) {
      setFormError('Vui lòng nhập Ngành đào tạo!');
      return;
    }
    if (!decisionNumber) {
      setFormError('Vui lòng nhập Số quyết định công nhận tốt nghiệp!');
      return;
    }

    const gpaError = getGpaValidationMessage(gpaValue, formData.classification);
    if (gpaError) {
      setAlertModal({
        open: true,
        title: gpaError.startsWith('GPA ') && gpaError.includes('tương ứng') ? 'Xếp loại tốt nghiệp không khớp' : 'Điểm GPA không hợp lệ',
        message: gpaError,
        type: 'warning'
      });
      return;
    }

    // 1. Ràng buộc: Kiểm tra không cho tạo trùng số hiệu văn bằng
    const isDuplicateCode = certificates.some(
      c => (c.certificate_code || c.code || '').toString().trim().toLowerCase() === certCode.toLowerCase()
    );
    if (isDuplicateCode) {
      setAlertModal({
        open: true,
        title: 'Cảnh báo trùng số hiệu văn bằng',
        message: `Số hiệu văn bằng "${certCode}" đã tồn tại trên hệ thống, vui lòng kiểm tra lại!`,
        type: 'warning'
      });
      return;
    }

    // 2. Ràng buộc: Kiểm tra không cho tạo trùng mã sinh viên (sinh viên đã có văn bằng chưa thu hồi)
    const existingCertStudent = certificates.find(
      c => c.status !== 'revoked' && (c.student_code || c.studentCode || '').toString().trim().toLowerCase() === stCode.toLowerCase()
    );
    if (existingCertStudent) {
      setAlertModal({
        open: true,
        title: 'Cảnh báo trùng mã sinh viên',
        message: `Sinh viên có mã "${stCode}" đã được cấp/tạo văn bằng trên hệ thống (Số hiệu: ${existingCertStudent.certificate_code || existingCertStudent.code}). Không thể tạo trùng văn bằng cho cùng một sinh viên!`,
        type: 'warning'
      });
      return;
    }

    // 3. Ràng buộc: Kiểm tra mã sinh viên phải tồn tại trong cơ sở dữ liệu sinh viên
    const normalizeStr = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const matchedStudent = studentList.find(
      s => (s.student_code || s.studentCode || '').toString().trim().toLowerCase() === stCode.toLowerCase()
    );

    if (!matchedStudent) {
      setAlertModal({
        open: true,
        title: 'Thông báo dữ liệu sinh viên',
        message: `Không tìm thấy sinh viên có mã "${stCode}" trong hệ thống cơ sở dữ liệu sinh viên! Vui lòng kiểm tra lại MSSV.`,
        type: 'warning'
      });
      return;
    }
    if (!matchedStudent.program_id) {
      setAlertModal({
        open: true,
        title: 'Sinh viên chưa có chương trình đào tạo',
        message: 'Hãy cập nhật trường và chương trình đào tạo cho sinh viên trước khi tạo văn bằng.',
        type: 'warning'
      });
      return;
    }

    if (matchedStudent.graduation_status === 'suspended') {
      setAlertModal({
        open: true,
        title: 'Sinh viên chưa đủ điều kiện cấp bằng',
        message: 'Sinh viên đang tạm dừng học tập nên không thể tạo văn bằng.',
        type: 'warning'
      });
      return;
    }

    // 4. Ràng buộc: Đúng mã đúng tên mới cho tạo (so sánh chính xác họ tên nhập vào với họ tên gốc trong hồ sơ)
    const registeredName = matchedStudent.full_name || matchedStudent.fullName || '';
    if (normalizeStr(registeredName) !== normalizeStr(stName)) {
      setAlertModal({
        open: true,
        title: 'Họ tên sinh viên không khớp',
        message: `Họ tên nhập vào "${stName}" không khớp với hồ sơ của Mã sinh viên ${stCode}! Họ tên đúng trong hồ sơ sinh viên là: "${registeredName}". Vui lòng sửa lại đúng tên mới cho tạo!`,
        type: 'warning'
      });
      return;
    }

    const registeredMajor = matchedStudent.department || '';
    if (normalizeText(major) !== normalizeText(registeredMajor)) {
      setAlertModal({
        open: true,
        title: 'Ngành đào tạo không khớp',
        message: `Ngành "${major}" không khớp với hồ sơ sinh viên ${stCode}. Ngành đã đăng ký là "${registeredMajor}".`,
        type: 'warning'
      });
      return;
    }

    try {
      // Đặt status mặc định = 'pending' (Không đẩy luôn lên Blockchain khi tạo mới)
      const res = await api.createCertificate({
        certificate_code: certCode,
        student_id: matchedStudent.id,
        school_id: matchedStudent.school_id,
        program_id: matchedStudent.program_id,
        student_code: stCode,
        student_name: registeredName,
        major: major,
        degree_type: formData.degreeType,
        education_mode: formData.educationMode,
        gpa: formData.gpa || null,
        classification: formData.classification,
        issue_date: formData.issueDate,
        decision_number: decisionNumber,
        status: 'pending'
      });

      if (res && res.success) {
        setIsAddOpen(false);
        showToast(res.emailNotificationSent
          ? 'Tạo văn bằng thành công, email đã gửi đến sinh viên.'
          : 'Tạo văn bằng thành công, nhưng chưa gửi được email cho sinh viên.');
        fetchCertificates();
      } else {
        const msg = res.message || 'Lỗi tạo văn bằng.';
        setAlertModal({
          open: true,
          title: 'Thông báo',
          message: msg,
          type: 'warning'
        });
      }
    } catch (err) {
      setFormError('Không thể kết nối đến máy chủ Backend.');
    }
  };

  // Open Edit Modal (Chặn nếu văn bằng đã đẩy lên Blockchain)
  const handleOpenEdit = (cert) => {
    if (isBlockchainAnchored(cert)) {
      setAlertModal({
        open: true,
        title: 'Không thể chỉnh sửa',
        message: `Văn bằng số hiệu ${cert.certificate_code || cert.code} đã được xác thực và lưu trữ trên Blockchain Sepolia. Do tính chất bất biến của chuỗi khối, dữ liệu văn bằng không thể chỉnh sửa!`,
        type: 'warning'
      });
      return;
    }

    setFormError('');
    setSelectedCert(cert);
    setFormData({
      code: cert.certificate_code || cert.code || '',
      studentId: cert.student_id || '',
      studentName: cert.student_name || cert.studentName || '',
      studentCode: cert.student_code || cert.studentCode || '',
      major: cert.major || '',
      degreeType: cert.degree_type || cert.degreeType || 'Đại học',
      educationMode: cert.education_mode || cert.educationMode || 'Chính quy',
      gpa: cert.gpa || '',
      classification: cert.classification || 'Giỏi',
      issueDate: formatDateForInput(cert.issue_date || cert.issueDate),
      decisionNumber: cert.decision_number || cert.decisionNumber || '',
      status: cert.status || 'pending'
    });
    setIsEditOpen(true);
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCert) return;

    if (isBlockchainAnchored(selectedCert)) {
      setAlertModal({
        open: true,
        title: 'Không thể chỉnh sửa',
        message: 'Văn bằng đã được xác thực trên Blockchain, không thể chỉnh sửa thông tin!',
        type: 'warning'
      });
      return;
    }

    setFormError('');

    const certCode = (formData.code || '').trim();
    const stCode = (formData.studentCode || '').trim();
    const stName = (formData.studentName || '').trim();
    const major = (formData.major || '').trim();
    const decisionNumber = (formData.decisionNumber || '').trim();
    const gpaValue = (formData.gpa || '').trim();

    if (!certCode) {
      setFormError('Vui lòng nhập Số hiệu văn bằng!');
      return;
    }
    if (!stCode) {
      setFormError('Vui lòng nhập Mã số sinh viên (MSSV)!');
      return;
    }
    if (!stName) {
      setFormError('Vui lòng nhập Họ và tên sinh viên!');
      return;
    }
    if (!major) {
      setFormError('Vui lòng nhập Ngành đào tạo!');
      return;
    }
    if (!decisionNumber) {
      setFormError('Vui lòng nhập Số quyết định công nhận tốt nghiệp!');
      return;
    }

    const gpaError = getGpaValidationMessage(gpaValue, formData.classification);
    if (gpaError) {
      setAlertModal({
        open: true,
        title: gpaError.includes('tương ứng') ? 'Xếp loại tốt nghiệp không khớp' : 'Điểm GPA không hợp lệ',
        message: gpaError,
        type: 'warning'
      });
      return;
    }

    // 1. Ràng buộc: Kiểm tra trùng số hiệu văn bằng với các văn bằng khác
    const isDuplicateCode = certificates.some(
      c => c.id !== selectedCert.id && (c.certificate_code || c.code || '').toString().trim().toLowerCase() === certCode.toLowerCase()
    );
    if (isDuplicateCode) {
      setAlertModal({
        open: true,
        title: 'Cảnh báo trùng số hiệu văn bằng',
        message: `Số hiệu văn bằng "${certCode}" đã tồn tại trên hệ thống, vui lòng kiểm tra lại!`,
        type: 'warning'
      });
      return;
    }

    // 2. Ràng buộc: Kiểm tra trùng mã sinh viên với văn bằng khác
    const existingCertStudent = certificates.find(
      c => c.id !== selectedCert.id && c.status !== 'revoked' && (c.student_code || c.studentCode || '').toString().trim().toLowerCase() === stCode.toLowerCase()
    );
    if (existingCertStudent) {
      setAlertModal({
        open: true,
        title: 'Cảnh báo trùng mã sinh viên',
        message: `Sinh viên có mã "${stCode}" đã có văn bằng khác trên hệ thống (Số hiệu: ${existingCertStudent.certificate_code || existingCertStudent.code}). Không thể cập nhật trùng!`,
        type: 'warning'
      });
      return;
    }

    // 3. Ràng buộc: Kiểm tra mã sinh viên phải tồn tại trong danh sách sinh viên
    const validStudent = studentList.find(
      st => (st.student_code || st.studentCode || '').toString().trim().toLowerCase() === stCode.toLowerCase()
    );
    if (!validStudent) {
      setAlertModal({
        open: true,
        title: 'Mã sinh viên không hợp lệ',
        message: `Không tìm thấy sinh viên có mã "${stCode}" trên hệ thống, vui lòng kiểm tra lại!`,
        type: 'warning'
      });
      return;
    }
    if (!validStudent.program_id) {
      setAlertModal({
        open: true,
        title: 'Sinh viên chưa có chương trình đào tạo',
        message: 'Hãy cập nhật trường và chương trình đào tạo cho sinh viên trước khi cập nhật văn bằng.',
        type: 'warning'
      });
      return;
    }

    if (validStudent.graduation_status === 'suspended') {
      setAlertModal({
        open: true,
        title: 'Sinh viên chưa đủ điều kiện cấp bằng',
        message: 'Sinh viên đang tạm dừng học tập nên không thể cập nhật văn bằng.',
        type: 'warning'
      });
      return;
    }

    // 4. Ràng buộc: Đúng mã đúng tên mới cho cập nhật
    const normalizeStr = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const officialName = validStudent.full_name || validStudent.fullName || '';
    if (normalizeStr(stName) !== normalizeStr(officialName)) {
      setAlertModal({
        open: true,
        title: 'Thông tin sinh viên không khớp',
        message: `Họ tên sinh viên "${stName}" không khớp với Mã sinh viên "${stCode}" (Hồ sơ gốc: ${officialName}). Vui lòng nhập đúng họ tên sinh viên!`,
        type: 'warning'
      });
      return;
    }

    const registeredMajor = validStudent.department || '';
    if (normalizeText(major) !== normalizeText(registeredMajor)) {
      setAlertModal({
        open: true,
        title: 'Ngành đào tạo không khớp',
        message: `Ngành "${major}" không khớp với hồ sơ sinh viên ${stCode}. Ngành đã đăng ký là "${registeredMajor}".`,
        type: 'warning'
      });
      return;
    }

    try {
      const res = await api.updateCertificate(selectedCert.id, {
        certificate_code: certCode,
        student_name: validStudent.full_name || validStudent.fullName || stName,
        student_code: validStudent.student_code || validStudent.studentCode || stCode,
        major: major,
        degree_type: formData.degreeType,
        education_mode: formData.educationMode,
        gpa: formData.gpa,
        classification: formData.classification,
        issue_date: formData.issueDate,
        decision_number: decisionNumber
      });
      if (res && res.success) {
        setIsEditOpen(false);
        showToast('Cập nhật thông tin văn bằng thành công!');
        fetchCertificates();
      } else {
        const msg = res.message || 'Lỗi cập nhật văn bằng.';
        setFormError(msg);
        setAlertModal({
          open: true,
          title: 'Lỗi cập nhật văn bằng',
          message: msg,
          type: 'danger'
        });
      }
    } catch (err) {
      setFormError('Không thể kết nối Server.');
      setAlertModal({
        open: true,
        title: 'Lỗi kết nối',
        message: 'Không thể kết nối đến máy chủ Backend.',
        type: 'danger'
      });
    }
  };

  // Open View Modal
  const handleOpenView = (cert) => {
    setSelectedCert(cert);
    setIsViewOpen(true);
  };

  // Open Delete Modal (Dành riêng cho văn bằng CHƯA đẩy lên Blockchain)
  const handleOpenDelete = (cert) => {
    setSelectedCert(cert);
    setIsDeleteOpen(true);
  };

  // Handle Delete Confirm (Xóa hoàn toàn khỏi CSDL)
  const handleDeleteConfirm = async () => {
    if (!selectedCert) return;
    try {
      const res = await api.deleteCertificate(selectedCert.id);
      if (res && res.success) {
        setIsDeleteOpen(false);
        showToast(`Đã xóa văn bằng số hiệu ${selectedCert.certificate_code || selectedCert.code} khỏi hệ thống thành công.`);
        fetchCertificates();
      } else {
        setAlertModal({
          open: true,
          title: 'Lỗi xóa văn bằng',
          message: res.message || 'Không thể xóa văn bằng này.',
          type: 'danger'
        });
      }
    } catch (err) {
      alert('Không thể kết nối đến máy chủ.');
    }
  };

  // Open Revoke Modal (Dành riêng cho văn bằng ĐÃ xác thực trên Blockchain)
  const handleOpenRevoke = (cert) => {
    setSelectedCert(cert);
    setRevokeReason('');
    setIsRevokeOpen(true);
  };

  // Handle Revoke Confirm (Thu hồi văn bằng trên Blockchain & CSDL)
  const handleRevokeConfirm = async () => {
    if (!selectedCert) return;
    if (!revokeReason.trim()) {
      alert('Vui lòng nhập lý do thu hồi văn bằng.');
      return;
    }
    try {
      const res = await api.revokeCertificate(selectedCert.id, revokeReason.trim());
      if (res && res.success) {
        setIsRevokeOpen(false);
        showToast(`Đã thu hồi văn bằng số hiệu ${selectedCert.certificate_code || selectedCert.code}.`);
        fetchCertificates();
      } else {
        setAlertModal({
          open: true,
          title: 'Lỗi thu hồi văn bằng',
          message: res.message || 'Không thể thu hồi văn bằng.',
          type: 'danger'
        });
      }
    } catch (err) {
      alert('Không thể kết nối đến máy chủ.');
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'issued':
        return <span className="sd-badge green"><FaCheck style={{marginRight: '4px'}} /> Đã xác thực Blockchain</span>;
      case 'pending':
        return <span className="sd-badge orange">Chờ phê duyệt</span>;
      case 'revoked':
        return <span className="sd-badge red">Đã thu hồi</span>;
      default:
        return <span className="sd-badge gray">Đã xác thực</span>;
    }
  };

  return (
    <div className="sd-view">
      <div className="sd-page-header">
        <div className="sd-page-title-area">
          <h2>Quản lý văn bằng</h2>
          <p>Danh sách văn bằng, chứng chỉ và tình trạng cấp phát trong hệ thống.</p>
        </div>
        <button className="sd-btn-primary" onClick={handleOpenAdd}>
          <FaPlus /> Cấp văn bằng mới
        </button>
      </div>

      <div className="sd-data-card">
        <div className="sd-filter-bar">
          <div className="sd-filter-left">
            <div className="sd-search-box">
              <FaSearch className="sd-search-icon" />
              <input 
                type="text" 
                className="sd-search-input" 
                placeholder="Tìm tên sinh viên, MSSV, số hiệu..." 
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
                aria-label="Lọc văn bằng theo trường"
            >
                {!isSchoolUser && <option value="">Tất cả trường</option>}
                {isSchoolUser && !schools.length && (
                  <option value="">{schoolsLoading ? 'Đang tải trường...' : 'Chưa liên kết trường'}</option>
                )}
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>{school.school_name}</option>
                ))}
            </select>
            <select className="sd-select" value={degreeFilter} onChange={(e) => {
              setDegreeFilter(e.target.value);
              setPage(1);
            }}>
              <option value="">Tất cả trình độ</option>
              <option value="Đại học">Đại học</option>
              <option value="Cao đẳng">Cao đẳng</option>
              <option value="Thạc sĩ">Thạc sĩ</option>
              <option value="Tiến sĩ">Tiến sĩ</option>
              <option value="Chứng chỉ">Chứng chỉ</option>
            </select>
            <select className="sd-select" value={statusFilter} onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}>
              <option value="">Tất cả trạng thái</option>
              <option value="issued">Đã xác thực</option>
              <option value="pending">Chờ phê duyệt</option>
              <option value="revoked">Đã thu hồi</option>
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
                <th>Số hiệu văn bằng</th>
                <th>Sinh viên</th>
                <th>Chương trình / Ngành</th>
                <th>Trình độ</th>
                <th>Ngày cấp</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                    <FaSpinner className="fa-spin" style={{ marginRight: '8px' }} /> Đang tải dữ liệu văn bằng từ Database...
                  </td>
                </tr>
              ) : certificates.length > 0 ? (
                certificates.map(cert => (
                  <tr key={cert.id}>
                    <td className="sd-td-bold">{cert.certificate_code || cert.code}</td>
                    <td>
                      <div className="sd-td-bold">{cert.student_name || cert.studentName}</div>
                      <div className="sd-td-subtext">MSSV: {cert.student_code || cert.studentCode}</div>
                    </td>
                    <td>{cert.major}</td>
                    <td>{cert.degree_type || cert.degreeType || 'Đại học'}</td>
                    <td>{formatDateDisplay(cert.issue_date || cert.issueDate)}</td>
                    <td>{getStatusBadge(cert.status)}</td>
                    <td className="sd-actions">
                      <button className="sd-action-btn" title="Xem chi tiết" onClick={() => handleOpenView(cert)}>
                        <FaEye />
                      </button>
                      <button 
                        className="sd-action-btn" 
                        title={isBlockchainAnchored(cert) ? "Văn bằng đã xác thực trên Blockchain (Không thể chỉnh sửa)" : "Chỉnh sửa"} 
                        style={isBlockchainAnchored(cert) ? { opacity: 0.35, cursor: 'not-allowed' } : {}}
                        onClick={() => handleOpenEdit(cert)}
                      >
                        <FaEdit />
                      </button>
                      {cert.status !== 'revoked' && (
                        isBlockchainAnchored(cert) ? (
                          <button 
                            className="sd-action-btn" 
                            title="Thu hồi văn bằng (Đã xác thực trên Blockchain)" 
                            style={{ color: '#ef4444' }} 
                            onClick={() => handleOpenRevoke(cert)}
                          >
                            <FaTrash />
                          </button>
                        ) : (
                          <button 
                            className="sd-action-btn" 
                            title="Xóa văn bằng (Chưa đẩy lên Blockchain)" 
                            style={{ color: '#ef4444' }} 
                            onClick={() => handleOpenDelete(cert)}
                          >
                            <FaTrash />
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                    Không tìm thấy văn bằng phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={totalCertificates} limit={PAGE_SIZE} onPageChange={setPage} />
      </div>

      {/* ── CREATE MODAL ── */}
      {isAddOpen && (
        <div className="sd-modal-overlay">
          <div className="sd-modal large">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaCertificate /></div>
                <h3>Tạo văn bằng mới </h3>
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
                    <label>Số hiệu văn bằng *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      placeholder="Ví dụ: UNI-2026-00123"
                      value={formData.code} 
                      onChange={(e) => setFormData({...formData, code: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Mã số sinh viên (MSSV) *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      placeholder="Ví dụ: 20201123"
                      list="studentCodeSuggestions"
                      value={formData.studentCode} 
                      onChange={(e) => {
                        const studentCode = e.target.value;
                        const matched = studentList.find((student) =>
                          String(student.student_code || student.studentCode || '').toLowerCase() === studentCode.trim().toLowerCase()
                        );
                        setFormData((current) => ({
                          ...current,
                          studentCode,
                          studentName: matched ? (matched.full_name || matched.fullName) : current.studentName,
                          major: matched ? matched.department : current.major
                        }));
                      }}
                    />
                    <datalist id="studentCodeSuggestions">
                      {studentList.map(st => (
                        <option key={st.id} value={st.student_code || st.studentCode}>
                          {st.full_name || st.fullName} - {st.department}
                        </option>
                      ))}
                    </datalist>
                  </div>
                  {formStudent && (
                    <div className="sd-form-group full-width">
                      <label>Trường và chương trình của sinh viên</label>
                      <input
                        className="sd-input"
                        readOnly
                        value={`${formStudent.school_name || 'Chưa có trường'} — ${formStudent.program_name || 'Chưa gán chương trình'}`}
                      />
                    </div>
                  )}
                  <div className="sd-form-group">
                    <label>Họ và tên sinh viên *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      placeholder="Ví dụ: Nguyễn Văn A"
                      value={formData.studentName} 
                      onChange={(e) => setFormData({...formData, studentName: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Chương trình đào tạo *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      placeholder="Ví dụ: Công nghệ thông tin"
                      list="majorSuggestions"
                      value={formData.major} 
                      onChange={(e) => setFormData({...formData, major: e.target.value})} 
                    />
                    <datalist id="majorSuggestions">
                      <option value="Công nghệ thông tin" />
                      <option value="Kỹ thuật phần mềm" />
                      <option value="Hệ thống thông tin" />
                      <option value="Khoa học máy tính" />
                      <option value="An toàn thông tin" />
                      <option value="Quản trị kinh doanh" />
                    </datalist>
                  </div>
                  <div className="sd-form-group">
                    <label>Trình độ đào tạo</label>
                    <select className="sd-input" value={formData.degreeType} onChange={(e) => setFormData({...formData, degreeType: e.target.value})}>
                      <option value="Đại học">Đại học</option>
                      <option value="Cao đẳng">Cao đẳng</option>
                      <option value="Thạc sĩ">Thạc sĩ</option>
                      <option value="Tiến sĩ">Tiến sĩ</option>
                      <option value="Chứng chỉ">Chứng chỉ</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Hình thức đào tạo</label>
                    <select className="sd-input" value={formData.educationMode} onChange={(e) => setFormData({...formData, educationMode: e.target.value})}>
                      <option value="Chính quy">Chính quy</option>
                      <option value="Vừa học vừa làm">Vừa học vừa làm</option>
                      <option value="Từ xa">Từ xa</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Điểm GPA tích lũy</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      placeholder="Từ 2.00 đến 4.00 (thang điểm 4.0)"
                      list="gpaSuggestions"
                      value={formData.gpa} 
                      onChange={(e) => handleGpaChange(e.target.value)} 
                    />
                    <datalist id="gpaSuggestions">
                      <option value="4.00" label="Xuất sắc (4.00)" />
                      <option value="3.80" label="Xuất sắc (3.80)" />
                      <option value="3.65" label="Xuất sắc (3.65)" />
                      <option value="3.50" label="Giỏi (3.50)" />
                      <option value="3.40" label="Giỏi (3.40)" />
                      <option value="3.20" label="Giỏi (3.20)" />
                      <option value="3.00" label="Khá (3.00)" />
                      <option value="2.80" label="Khá (2.80)" />
                      <option value="2.50" label="Khá (2.50)" />
                    </datalist>
                  </div>
                  <div className="sd-form-group">
                    <label>Xếp loại tốt nghiệp</label>
                    <select className="sd-input" value={formData.classification} onChange={(e) => setFormData({...formData, classification: e.target.value})}>
                      <option value="Xuất sắc">Xuất sắc</option>
                      <option value="Giỏi">Giỏi</option>
                      <option value="Khá">Khá</option>
                      <option value="Trung bình">Trung bình</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Số quyết định công nhận tốt nghiệp *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      placeholder="Ví dụ: QĐ-2026/QĐ-ĐH"
                      list="decisionSuggestions"
                      value={formData.decisionNumber} 
                      onChange={(e) => setFormData({...formData, decisionNumber: e.target.value})} 
                    />
                    <datalist id="decisionSuggestions">
                      <option value="QĐ-2026/QĐ-ĐH" />
                      <option value="QĐ-125/QĐ-ĐH" />
                      <option value="QĐ-528/QĐ-ĐH" />
                    </datalist>
                  </div>
                  <div className="sd-form-group">
                    <label>Ngày cấp bằng</label>
                    <input 
                      type="date" 
                      className="sd-input" 
                      value={formData.issueDate} 
                      onChange={(e) => setFormData({...formData, issueDate: e.target.value})} 
                    />
                  </div>
                </div>
              </div>
              <div className="sd-modal-footer">
                <button type="button" className="sd-btn-secondary" onClick={() => setIsAddOpen(false)}>Hủy</button>
                <button type="submit" className="sd-btn-primary"><FaCertificate /> Tạo văn bằng</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── EDIT MODAL ── */}
      {isEditOpen && selectedCert && (
        <div className="sd-modal-overlay">
          <div className="sd-modal large">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaEdit /></div>
                <h3>Chỉnh sửa thông tin văn bằng {selectedCert.certificate_code || selectedCert.code}</h3>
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
                    <label>Số hiệu văn bằng *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      value={formData.code} 
                      onChange={(e) => setFormData({...formData, code: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Mã số sinh viên (MSSV) *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      list="studentCodeSuggestions"
                      value={formData.studentCode} 
                      onChange={(e) => {
                        const code = e.target.value;
                        const matched = studentList.find(st => (st.student_code || st.studentCode) === code);
                        setFormData(prev => ({
                          ...prev,
                          studentCode: code,
                          studentName: matched ? (matched.full_name || matched.fullName) : prev.studentName,
                          major: matched ? matched.department : prev.major
                        }));
                      }} 
                    />
                  </div>
                  {formStudent && (
                    <div className="sd-form-group full-width">
                      <label>Trường và chương trình của sinh viên</label>
                      <input
                        className="sd-input"
                        readOnly
                        value={`${formStudent.school_name || 'Chưa có trường'} — ${formStudent.program_name || 'Chưa gán chương trình'}`}
                      />
                    </div>
                  )}
                  <div className="sd-form-group">
                    <label>Họ và tên sinh viên *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required 
                      value={formData.studentName} 
                      onChange={(e) => setFormData({...formData, studentName: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Ngành đào tạo *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      placeholder="Ví dụ: Công nghệ thông tin"
                      list="majorSuggestions"
                      value={formData.major} 
                      onChange={(e) => setFormData({...formData, major: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Trình độ đào tạo</label>
                    <select className="sd-input" value={formData.degreeType} onChange={(e) => setFormData({...formData, degreeType: e.target.value})}>
                      <option value="Đại học">Đại học</option>
                      <option value="Cao đẳng">Cao đẳng</option>
                      <option value="Thạc sĩ">Thạc sĩ</option>
                      <option value="Tiến sĩ">Tiến sĩ</option>
                      <option value="Chứng chỉ">Chứng chỉ</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Hình thức đào tạo</label>
                    <select className="sd-input" value={formData.educationMode} onChange={(e) => setFormData({...formData, educationMode: e.target.value})}>
                      <option value="Chính quy">Chính quy</option>
                      <option value="Vừa học vừa làm">Vừa học vừa làm</option>
                      <option value="Từ xa">Từ xa</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Điểm GPA tích lũy</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      placeholder="Ví dụ: 3.50 (Thang điểm 4.0)"
                      list="gpaSuggestions"
                      value={formData.gpa} 
                      onChange={(e) => handleGpaChange(e.target.value)} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Xếp loại tốt nghiệp</label>
                    <select className="sd-input" value={formData.classification} onChange={(e) => setFormData({...formData, classification: e.target.value})}>
                      <option value="Xuất sắc">Xuất sắc</option>
                      <option value="Giỏi">Giỏi</option>
                      <option value="Khá">Khá</option>
                      <option value="Trung bình">Trung bình</option>
                    </select>
                  </div>
                  <div className="sd-form-group">
                    <label>Số quyết định công nhận tốt nghiệp *</label>
                    <input 
                      type="text" 
                      className="sd-input" 
                      required
                      placeholder="Ví dụ: QĐ-2026/QĐ-ĐH"
                      list="decisionSuggestions"
                      value={formData.decisionNumber} 
                      onChange={(e) => setFormData({...formData, decisionNumber: e.target.value})} 
                    />
                  </div>
                  <div className="sd-form-group">
                    <label>Ngày cấp bằng</label>
                    <input 
                      type="date" 
                      className="sd-input" 
                      value={formData.issueDate} 
                      onChange={(e) => setFormData({...formData, issueDate: e.target.value})} 
                    />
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

      {/* ── VIEW MODAL ── */}
      {isViewOpen && selectedCert && (
        <div className="sd-modal-overlay">
          <div className="sd-modal large">
            <div className="sd-modal-header">
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge"><FaQrcode /></div>
                <h3>Chi tiết văn bằng số & Mã QR Blockchain</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsViewOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body sd-cert-view-body">
              <CertificateDiplomaPreview certificate={{
                code: selectedCert.certificate_code || selectedCert.code,
                schoolName: selectedCert.school_name || selectedCert.issuing_school_name,
                degreeType: selectedCert.degree_type || selectedCert.degreeType,
                major: selectedCert.major,
                studentName: selectedCert.student_name || selectedCert.studentName,
                studentCode: selectedCert.student_code || selectedCert.studentCode,
                dateOfBirth: formatDateDisplay(selectedCert.student_date_of_birth || selectedCert.date_of_birth),
                classification: selectedCert.classification,
                educationMode: selectedCert.education_mode || selectedCert.educationMode,
                issueDate: formatDateDisplay(selectedCert.issue_date || selectedCert.issueDate),
                status: selectedCert.status,
                certificateHash: selectedCert.certificate_hash || selectedCert.hash
              }} />
              <CertificateBlockchainInfo certificate={selectedCert} />
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" onClick={() => setIsViewOpen(false)}>Đóng</button>
              <button className="sd-btn-primary" onClick={handleDownloadCertificate}><FaDownload /> Tải bản thể hiện PDF</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL XÓA VĂN BẰNG (DÀNH CHO VĂN BẰNG CHƯA ĐẨY LÊN BLOCKCHAIN) ── */}
      {isDeleteOpen && selectedCert && (
        <div className="sd-modal-overlay">
          <div className="sd-modal" style={{ maxWidth: '480px' }}>
            <div className="sd-modal-header" style={{ backgroundColor: '#fef2f2' }}>
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge" style={{ background: '#fee2e2', color: '#ef4444' }}><FaTrash /></div>
                <h3 style={{ color: '#991b1b' }}>Xác nhận xóa văn bằng</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsDeleteOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body">
              <p style={{ fontSize: '14.5px', color: '#334155', lineHeight: '1.6', marginBottom: '14px' }}>
                Bạn có chắc chắn muốn xóa văn bằng số hiệu <strong>{selectedCert.certificate_code || selectedCert.code}</strong> của sinh viên <strong>{selectedCert.student_name || selectedCert.studentName}</strong> không?
              </p>
              <div style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '12px 14px', fontSize: '13px', color: '#92400e', lineHeight: '1.5' }}>
                ℹ️ Văn bằng này đang ở trạng thái chờ duyệt (chưa xác thực trên Blockchain). Thao tác này sẽ xóa hoàn toàn bản ghi khỏi hệ thống cơ sở dữ liệu.
              </div>
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" onClick={() => setIsDeleteOpen(false)}>Hủy bỏ</button>
              <button className="sd-btn-danger" onClick={handleDeleteConfirm}>Xác nhận xóa</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL THU HỒI VĂN BẰNG (DÀNH CHO VĂN BẰNG ĐÃ XÁC THỰC TRÊN BLOCKCHAIN) ── */}
      {isRevokeOpen && selectedCert && (
        <div className="sd-modal-overlay">
          <div className="sd-modal" style={{ maxWidth: '520px' }}>
            <div className="sd-modal-header" style={{ backgroundColor: '#fef2f2' }}>
              <div className="sd-modal-title">
                <div className="sd-modal-icon-badge" style={{ background: '#fee2e2', color: '#ef4444' }}><FaExclamationTriangle /></div>
                <h3 style={{ color: '#991b1b' }}>Thu hồi văn bằng đã xác thực</h3>
              </div>
              <button className="sd-modal-close-btn" onClick={() => setIsRevokeOpen(false)}><FaTimes /></button>
            </div>
            <div className="sd-modal-body">
              <p style={{ fontSize: '14px', color: '#334155', marginBottom: '12px', lineHeight: '1.5' }}>
                Văn bằng số hiệu <strong>{selectedCert.certificate_code || selectedCert.code}</strong> của sinh viên <strong>{selectedCert.student_name || selectedCert.studentName}</strong> đã được xác thực trên Blockchain.
              </p>
              <p style={{ fontSize: '13.5px', color: '#b91c1c', fontWeight: '600', marginBottom: '16px', lineHeight: '1.5' }}>
                ⚠️ Bạn có chắc chắn muốn thu hồi văn bằng này không? Hành động này sẽ chuyển trạng thái văn bằng thành <strong>ĐÃ THU HỒI (REVOKED)</strong> trên hệ thống và công khai trên cổng tra cứu.
              </p>
              <div className="sd-form-group">
                <label>Lý do thu hồi *</label>
                <textarea 
                  className="sd-input" 
                  rows="3" 
                  placeholder="Nhập lý do thu hồi (Ví dụ: Phát hiện sai lệch hồ sơ tốt nghiệp, quyết định kỷ luật)..."
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                />
              </div>
            </div>
            <div className="sd-modal-footer">
              <button className="sd-btn-secondary" onClick={() => setIsRevokeOpen(false)}>Hủy bỏ</button>
              <button className="sd-btn-danger" onClick={handleRevokeConfirm}>Xác nhận Thu hồi</button>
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

      {/* Toast alert */}
      {toastMessage && (
        <div className="sd-toast success">
          <FaCheck /> {toastMessage}
        </div>
      )}
    </div>
  );
};

export default SchoolCertificates;
