INSERT INTO schools (
  user_id, school_name, school_code, school_type, establishment_year,
  license_number, website, wallet_address, is_verified, certificate_count
)
SELECT NULL, 'Trường Đại học FPT', 'FPTU', 'university', 2006,
       'GP-FPTU-2026', 'https://daihoc.fpt.edu.vn',
       '0xc3d4e5f6c3d4e5f6c3d4e5f6c3d4e5f6c3d4e5f6', TRUE, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = 'FPTU');

INSERT INTO schools (
  user_id, school_name, school_code, school_type, establishment_year,
  license_number, website, wallet_address, is_verified, certificate_count
)
SELECT NULL, 'Trường Đại học Công nghiệp', 'HaUI', 'university', 2005,
       'GP-HaUI-2026', 'https://haui.edu.vn',
       '0xd4e5f6a7d4e5f6a7d4e5f6a7d4e5f6a7d4e5f6a7', TRUE, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = 'HaUI');

INSERT INTO schools (
  user_id, school_name, school_code, school_type, establishment_year,
  license_number, website, wallet_address, is_verified, certificate_count
)
SELECT NULL, 'Trường Đại Học Điện Lực', 'EPU', 'university', 1961,
       'GP-EPU-2026', 'https://epu.edu.vn',
       '0xe5f6a7b8e5f6a7b8e5f6a7b8e5f6a7b8e5f6a7b8', TRUE, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = 'EPU');

INSERT INTO programs (
  school_id, program_code, program_name, sub_name, department,
  education_system, duration, status
)
SELECT s.id, p.program_code, p.program_name, 'Chương trình chuẩn',
       p.department, 'Đại học chính quy', p.duration, 'active'
FROM schools s
JOIN (
  SELECT 'FPTU' AS school_code, 'CTDT-FPTU-KTPM' AS program_code,
         'Kỹ thuật phần mềm' AS program_name, 'Khoa Công nghệ thông tin' AS department,
         '4 năm' AS duration
  UNION ALL SELECT 'FPTU', 'CTDT-FPTU-AI', 'Trí tuệ nhân tạo',
         'Khoa Công nghệ thông tin', '4 năm'
  UNION ALL SELECT 'FPTU', 'CTDT-FPTU-QTKD', 'Quản trị kinh doanh',
         'Khoa Quản trị kinh doanh', '4 năm'
  UNION ALL SELECT 'HaUI', 'CTDT-HAUI-CK', 'Công nghệ kỹ thuật cơ khí',
         'Khoa Cơ khí', '4 năm'
  UNION ALL SELECT 'HaUI', 'CTDT-HAUI-OTO', 'Công nghệ kỹ thuật ô tô',
         'Khoa Công nghệ ô tô', '4 năm'
  UNION ALL SELECT 'HaUI', 'CTDT-HAUI-KT', 'Kế toán',
         'Khoa Kế toán', '4 năm'
  UNION ALL SELECT 'EPU', 'CTDT-EPU-DIEN', 'Hệ thống điện',
         'Khoa Kỹ thuật điện', '4.5 năm'
  UNION ALL SELECT 'EPU', 'CTDT-EPU-DT', 'Công nghệ kỹ thuật điện - điện tử',
         'Khoa Kỹ thuật điện', '4.5 năm'
  UNION ALL SELECT 'EPU', 'CTDT-EPU-NL', 'Quản lý năng lượng',
         'Khoa Quản lý năng lượng', '4 năm'
) p ON p.school_code = s.school_code
WHERE NOT EXISTS (
  SELECT 1
  FROM programs existing
  WHERE existing.school_id = s.id
    AND (existing.program_code = p.program_code OR existing.program_name = p.program_name)
);
