UPDATE students st
JOIN (
  SELECT student_id, MIN(program_id) AS program_id
  FROM certificates
  WHERE program_id IS NOT NULL
  GROUP BY student_id
  HAVING COUNT(DISTINCT program_id) = 1
) linked_program ON linked_program.student_id = st.id
JOIN programs p ON p.id = linked_program.program_id
JOIN certificates c
  ON c.student_id = st.id
 AND c.program_id = p.id
 AND c.major = p.program_name
SET st.program_id = p.id,
    st.department = p.program_name
WHERE st.program_id IS NULL;
