import React from 'react';
import { FaEnvelope } from 'react-icons/fa';
import './CertificateStudentContactInfo.css';

const CertificateStudentContactInfo = ({ email }) => (
  <section className="certificate-student-contact">
    <h4 className="certificate-student-contact__title">
      <FaEnvelope /> Thông tin liên hệ sinh viên
    </h4>
    <div className="certificate-student-contact__details">
      <span className="certificate-student-contact__label">Email sinh viên:</span>
      {email ? (
        <a className="certificate-student-contact__email" href={`mailto:${email}`}>
          {email}
        </a>
      ) : (
        <span className="certificate-student-contact__email">Chưa cập nhật</span>
      )}
    </div>
  </section>
);

export default CertificateStudentContactInfo;
