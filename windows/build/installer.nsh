; Teks sambutan & penutup pemasang DEUA (ASCII saja agar aman di NSIS).
!macro customHeader
  !ifdef MUI_WELCOMEPAGE_TITLE
    !undef MUI_WELCOMEPAGE_TITLE
  !endif
  !ifdef MUI_WELCOMEPAGE_TEXT
    !undef MUI_WELCOMEPAGE_TEXT
  !endif
  !ifdef MUI_FINISHPAGE_TITLE
    !undef MUI_FINISHPAGE_TITLE
  !endif
  !ifdef MUI_FINISHPAGE_TEXT
    !undef MUI_FINISHPAGE_TEXT
  !endif
  !define MUI_WELCOMEPAGE_TITLE "Selamat datang di DEUA"
  !define MUI_WELCOMEPAGE_TEXT "DEUA adalah aplikasi portal kelas X DKV 2 SMKN 9 Bandung.$\r$\n$\r$\nAplikasi ini dirancang untuk hal yang baik: tanpa iklan, tanpa pelacak, tidak mengandung virus, dan tidak butuh hak administrator.$\r$\n$\r$\nKlik Next untuk melanjutkan."
  !define MUI_FINISHPAGE_TITLE "DEUA siap digunakan"
  !define MUI_FINISHPAGE_TEXT "Pemasangan selesai. Terima kasih sudah memercayai DEUA.$\r$\n$\r$\nKetika ada versi baru, DEUA akan memberi tahu Anda dan memasangnya langsung dari dalam aplikasi."
!macroend
