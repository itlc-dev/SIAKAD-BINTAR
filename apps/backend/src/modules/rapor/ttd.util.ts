/** Re-export utilitas tanda tangan HMAC dari `common/ttd.util` (LP-06) agar impor internal modul rapor tetap utuh. */
export {
  bacaRahasiaTtd, buatTokenKwitansi, signTtd, tautanHalamanVerifikasi, tautanVerifikasi, uraiToken, uraiTokenKwitansi, verifyTtd,
} from '../../common/ttd.util';
