ALTER TABLE programs
  DROP INDEX program_code,
  ADD UNIQUE KEY uq_program_school_code (school_id, program_code),
  ADD UNIQUE KEY uq_program_school_name (school_id, program_name);
