ALTER TABLE students
  ADD COLUMN program_id INT NULL AFTER school_id,
  ADD INDEX idx_student_program (program_id),
  ADD CONSTRAINT fk_students_program
    FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT;
