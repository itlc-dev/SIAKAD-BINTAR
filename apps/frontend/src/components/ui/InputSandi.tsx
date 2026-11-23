import { CButton, CFormInput, CInputGroup, CInputGroupText } from '@coreui/react';
import { useState, type ReactNode } from 'react';

export interface InputSandiProps {
  id?: string;
  value: string;
  onChange: (nilai: string) => void;
  placeholder?: string;
  autoComplete?: string;
  ariaLabel?: string;
  maxLength?: number;
  disabled?: boolean;
  invalid?: boolean;
  /** Elemen awalan opsional di dalam CInputGroup (mis. ikon gembok di LoginPage). */
  awalan?: ReactNode;
  className?: string;
}

/** Input kata sandi dengan tombol Tampilkan/Sembunyikan (BUG-090). Dipakai di Login, Aktivasi, Profil Saya, dan FormBuilder. */
export function InputSandi({
  id, value, onChange, placeholder, autoComplete, ariaLabel, maxLength, disabled, invalid, awalan, className,
}: InputSandiProps) {
  const [lihat, setLihat] = useState(false);
  return (
    <CInputGroup className={className}>
      {awalan && <CInputGroupText>{awalan}</CInputGroupText>}
      <CFormInput
        id={id}
        type={lihat ? 'text' : 'password'}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-label={ariaLabel}
        maxLength={maxLength}
        disabled={disabled}
        invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <CButton
        type="button"
        color="secondary"
        variant="outline"
        disabled={disabled}
        onClick={() => setLihat((v) => !v)}
        aria-pressed={lihat}
      >
        {lihat ? 'Sembunyikan' : 'Tampilkan'}
      </CButton>
    </CInputGroup>
  );
}
