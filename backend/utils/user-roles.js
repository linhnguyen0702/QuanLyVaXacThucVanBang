const ROLE_POSITIONS = {
  admin: "Quản trị viên Hệ thống Văn bằng số",
  school: "Quản lý nhà trường",
  officer: "Cán bộ đào tạo",
  student: "Sinh viên",
};

const getDefaultPosition = (role) => ROLE_POSITIONS[role] || "Cán bộ";

module.exports = { getDefaultPosition };
