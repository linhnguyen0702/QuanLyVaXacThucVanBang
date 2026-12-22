const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

const getHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

const getReportPayload = (filters) => {
  const { reportType, ...payload } = filters;
  return { ...payload, type_key: payload.type_key || reportType };
};

export const api = {
  // Auth
  login: async (email, password, role) => {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, role })
    });
    return res.json();
  },

  googleLogin: async (code) => {
    const res = await fetch(`${API_BASE_URL}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
    return res.json();
  },

  sendSupportRequest: async (request) => {
    const res = await fetch(`${API_BASE_URL}/auth/support-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    });
    return res.json();
  },

  sendContactSupportRequest: async (request) => {
    const res = await fetch(`${API_BASE_URL}/auth/contact-support`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    });
    return res.json();
  },

  sendGuideChatMessage: async (message, history = []) => {
    const res = await fetch(`${API_BASE_URL}/chat/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history })
    });
    return res.json();
  },

  register: async (userData) => {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    return res.json();
  },

  getMe: async () => {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: getHeaders()
    });
    return res.json();
  },

  updateProfile: async (data) => {
    const res = await fetch(`${API_BASE_URL}/auth/update-profile`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  updateStudentProfile: async (data) => {
    const res = await fetch(`${API_BASE_URL}/auth/student-profile`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  connectWallet: async (wallet_address) => {
    const res = await fetch(`${API_BASE_URL}/auth/connect-wallet`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ wallet_address })
    });
    return res.json();
  },

  changePassword: async (data) => {
    const res = await fetch(`${API_BASE_URL}/auth/change-password`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  // Certificates
  getCertificates: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/certificates?${query}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  getPublicCertificates: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/certificates?${query}`);
    return res.json();
  },

  getCertificateById: async (id) => {
    const res = await fetch(`${API_BASE_URL}/certificates/${id}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  createCertificate: async (data) => {
    const res = await fetch(`${API_BASE_URL}/certificates`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  revokeCertificate: async (id, reason) => {
    const res = await fetch(`${API_BASE_URL}/certificates/${id}/revoke`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ reason })
    });
    return res.json();
  },

  getStatsSummary: async () => {
    const res = await fetch(`${API_BASE_URL}/certificates/stats/summary`, {
      headers: getHeaders()
    });
    return res.json();
  },

  getIssuanceTrend: async () => {
    const res = await fetch(`${API_BASE_URL}/certificates/stats/issuance-trend`, {
      headers: getHeaders()
    });
    return res.json();
  },

  getDashboardStats: async () => {
    const res = await fetch(`${API_BASE_URL}/certificates/stats/dashboard`, {
      headers: getHeaders()
    });
    return res.json();
  },

  // Verification
  verifyCertificate: async (queryStr, method = 'certificate_code') => {
    const res = await fetch(`${API_BASE_URL}/verification/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: queryStr, method })
    });
    return res.json();
  },

  getVerificationLogs: async () => {
    const res = await fetch(`${API_BASE_URL}/verification/logs`, {
      headers: getHeaders()
    });
    return res.json();
  },

  // Schools
  getSchools: async (params = {}) => {
    const queryParams = typeof params === 'string' ? { search: params } : params;
    const query = new URLSearchParams(queryParams).toString();
    const res = await fetch(`${API_BASE_URL}/schools?${query}`);
    return res.json();
  },

  createSchool: async (data) => {
    const res = await fetch(`${API_BASE_URL}/schools`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  // Students
  getStudents: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/students?${query}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  createStudent: async (data) => {
    const res = await fetch(`${API_BASE_URL}/students`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  updateStudent: async (id, data) => {
    const res = await fetch(`${API_BASE_URL}/students/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  deleteStudent: async (id) => {
    const res = await fetch(`${API_BASE_URL}/students/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  },

  // Certificates
  updateCertificate: async (id, data) => {
    const res = await fetch(`${API_BASE_URL}/certificates/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  deleteCertificate: async (id) => {
    const res = await fetch(`${API_BASE_URL}/certificates/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  },

  // Programs
  getPrograms: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/programs?${query}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  createProgram: async (data) => {
    const res = await fetch(`${API_BASE_URL}/programs`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  updateProgram: async (id, data) => {
    const res = await fetch(`${API_BASE_URL}/programs/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  deleteProgram: async (id) => {
    const res = await fetch(`${API_BASE_URL}/programs/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  },

  // Users & Roles
  getUsers: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/users?${query}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  getRoles: async () => {
    const res = await fetch(`${API_BASE_URL}/users/roles`, {
      headers: getHeaders()
    });
    return res.json();
  },

  updateUser: async (id, data) => {
    const res = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  deleteUser: async (id) => {
    const res = await fetch(`${API_BASE_URL}/users/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  },

  // Schools
  updateSchool: async (id, data) => {
    const res = await fetch(`${API_BASE_URL}/schools/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return res.json();
  },

  deleteSchool: async (id) => {
    const res = await fetch(`${API_BASE_URL}/schools/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  },

  // Reports
  getReports: async () => {
    const res = await fetch(`${API_BASE_URL}/reports`, {
      headers: getHeaders()
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Không thể tải lịch sử báo cáo.');
    }
    return data;
  },

  previewReport: async (filters) => {
    const res = await fetch(`${API_BASE_URL}/reports/preview`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(getReportPayload(filters))
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Không thể xem trước báo cáo.');
    }
    return data;
  },

  generateReport: async (filters) => {
    const res = await fetch(`${API_BASE_URL}/reports/generate`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(getReportPayload(filters))
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Không thể tạo báo cáo.');
    }
    return data;
  },

  getReportData: async (id) => {
    const res = await fetch(`${API_BASE_URL}/reports/${id}/data`, {
      headers: getHeaders()
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Không thể tải dữ liệu báo cáo.');
    }
    return data;
  },

  deleteReport: async (id) => {
    const res = await fetch(`${API_BASE_URL}/reports/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Không thể xóa báo cáo.');
    }
    return data;
  },

  // Audit Logs
  getAuditLogs: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE_URL}/logs/audit?${query}`, {
      headers: getHeaders()
    });
    return res.json();
  },

  getSystemSettings: async () => {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      headers: getHeaders()
    });
    return res.json();
  },

  updateSystemSettings: async (settings) => {
    const res = await fetch(`${API_BASE_URL}/settings`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(settings)
    });
    return res.json();
  },

  // Role-scoped notifications
  getNotifications: async () => {
    const res = await fetch(`${API_BASE_URL}/notifications`, {
      headers: getHeaders()
    });
    return res.json();
  },

  markNotificationRead: async (id) => {
    const res = await fetch(`${API_BASE_URL}/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      headers: getHeaders()
    });
    return res.json();
  },

  markAllNotificationsRead: async () => {
    const res = await fetch(`${API_BASE_URL}/notifications/read-all`, {
      method: 'PATCH',
      headers: getHeaders()
    });
    return res.json();
  },

  dismissNotification: async (id) => {
    const res = await fetch(`${API_BASE_URL}/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.json();
  }
};
