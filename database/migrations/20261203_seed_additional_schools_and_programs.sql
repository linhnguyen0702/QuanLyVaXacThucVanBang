INSERT INTO schools (
  user_id, school_name, school_code, school_type, establishment_year,
  license_number, website, wallet_address, is_verified, certificate_count
)
SELECT NULL, 'Trường Đại học Kinh tế Quốc dân', 'NEU', 'university', 1956,
       'GP-NEU-2026', 'https://neu.edu.vn',
       '0xa1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4', TRUE, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = 'NEU');

INSERT INTO schools (
  user_id, school_name, school_code, school_type, establishment_year,
  license_number, website, wallet_address, is_verified, certificate_count
)
SELECT NULL, 'Trường Đại học Công nghệ Thông tin - ĐHQG TP.HCM', 'UIT-VNUHCM',
       'university', 2006, 'GP-UIT-2026', 'https://uit.edu.vn',
       '0xb2c3d4e5b2c3d4e5b2c3d4e5b2c3d4e5b2c3d4e5', TRUE, 0
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM schools WHERE school_code = 'UIT-VNUHCM');

INSERT INTO programs (
  school_id, program_code, program_name, sub_name, department,
  education_system, duration, status
)
SELECT s.id, p.program_code, p.program_name, 'Chương trình chuẩn',
       p.department, p.education_system, p.duration, 'active'
FROM schools s
JOIN (
  SELECT 'HUST' AS school_code, 'CTDT-HUST-CNTT' AS program_code,
         'Công nghệ thông tin' AS program_name, 'Khoa Công nghệ thông tin' AS department,
         'Đại học chính quy' AS education_system, '4.5 năm' AS duration
  UNION ALL SELECT 'HUST', 'CTDT-HUST-DTVT', 'Kỹ thuật điện tử - viễn thông',
         'Khoa Điện tử viễn thông', 'Đại học chính quy', '5 năm'
  UNION ALL SELECT 'HUST', 'CTDT-HUST-CK', 'Kỹ thuật cơ khí',
         'Khoa Cơ khí', 'Đại học chính quy', '5 năm'
  UNION ALL SELECT 'PTIT', 'CTDT-PTIT-ATTT', 'An toàn thông tin',
         'Khoa An toàn thông tin', 'Đại học chính quy', '4.5 năm'
  UNION ALL SELECT 'PTIT', 'CTDT-PTIT-DTVT', 'Kỹ thuật điện tử viễn thông',
         'Khoa Điện tử viễn thông', 'Đại học chính quy', '4.5 năm'
  UNION ALL SELECT 'PTIT', 'CTDT-PTIT-QTKD', 'Quản trị kinh doanh',
         'Khoa Quản trị kinh doanh', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'NEU', 'CTDT-NEU-KTQT', 'Kinh tế quốc tế',
         'Khoa Kinh tế quốc tế', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'NEU', 'CTDT-NEU-TCNH', 'Tài chính - Ngân hàng',
         'Khoa Tài chính - Ngân hàng', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'NEU', 'CTDT-NEU-KT', 'Kế toán',
         'Khoa Kế toán', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'UIT-VNUHCM', 'CTDT-UIT-CNTT', 'Công nghệ thông tin',
         'Khoa Công nghệ thông tin', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'UIT-VNUHCM', 'CTDT-UIT-KHDL', 'Khoa học dữ liệu',
         'Khoa Khoa học và Kỹ thuật thông tin', 'Đại học chính quy', '4 năm'
  UNION ALL SELECT 'UIT-VNUHCM', 'CTDT-UIT-ATTT', 'An toàn thông tin',
         'Khoa An toàn thông tin', 'Đại học chính quy', '4 năm'
) p ON p.school_code = s.school_code
WHERE NOT EXISTS (
  SELECT 1
  FROM programs existing
  WHERE existing.school_id = s.id
    AND (existing.program_code = p.program_code OR existing.program_name = p.program_name)
);
