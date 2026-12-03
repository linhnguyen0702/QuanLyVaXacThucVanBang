ALTER TABLE certificates
  DROP FOREIGN KEY certificates_ibfk_3,
  ADD CONSTRAINT fk_certificates_program
    FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE RESTRICT;
