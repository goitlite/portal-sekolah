"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  fetchDaftarUjian,
  tambahDataUjian,
  editDataUjian,
  hapusDataUjian,
  aturTampilSesiUjian,
  fetchSemuaSiswaAsesmen,
  aturKebijakanKunciHp,
  resetPelanggaranSiswa,
  resetDeviceSiswa,
  kirimPesanUjian,
  hapusPesanUjian,
  hapusAkunSiswaAsesmen,
  verifyPinAdminAsesmen,
  fetchRekapNilaiUjian,
  sinkronkanAuditFormDatabase,
} from "@/services/guruAsesmenService";
import { getGuru } from "@/app/magang/lib/api";
import {
  evaluasiNilaiSiswa,
  deteksiJoki,
  kunciSiswaAsesmen,
  buatPayloadSinkronAuditForm,
} from "@/lib/auditAsesmenHelper";
import PanelLaporanJoki, { BadgeJoki } from "./PanelLaporanJoki";
import ModalPrintRekapUjian from "./ModalPrintRekapUjian";

// Alamat Email Bot Service Account untuk dibagikan (Viewer) pada Google Sheet Respon
const GOOGLE_BOT_EMAIL =
  "portal-bot@even-continuity-321209.iam.gserviceaccount.com";

// Palet warna kelas konsisten (Otomatis membedakan baris tiap kelas)
const PALET_WARNA_KELAS = [
  {
    bg: "bg-sky-50/70 hover:bg-sky-100/90",
    border: "border-l-sky-500",
    badge: "bg-sky-100 text-sky-900 border-sky-300",
  },
  {
    bg: "bg-emerald-50/70 hover:bg-emerald-100/90",
    border: "border-l-emerald-500",
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  {
    bg: "bg-amber-50/70 hover:bg-amber-100/90",
    border: "border-l-amber-500",
    badge: "bg-amber-100 text-amber-900 border-amber-300",
  },
  {
    bg: "bg-purple-50/70 hover:bg-purple-100/90",
    border: "border-l-purple-500",
    badge: "bg-purple-100 text-purple-900 border-purple-300",
  },
  {
    bg: "bg-teal-50/70 hover:bg-teal-100/90",
    border: "border-l-teal-500",
    badge: "bg-teal-100 text-teal-900 border-teal-300",
  },
  {
    bg: "bg-indigo-50/70 hover:bg-indigo-100/90",
    border: "border-l-indigo-500",
    badge: "bg-indigo-100 text-indigo-900 border-indigo-300",
  },
  {
    bg: "bg-orange-50/70 hover:bg-orange-100/90",
    border: "border-l-orange-500",
    badge: "bg-orange-100 text-orange-900 border-orange-300",
  },
  {
    bg: "bg-cyan-50/70 hover:bg-cyan-100/90",
    border: "border-l-cyan-500",
    badge: "bg-cyan-100 text-cyan-900 border-cyan-300",
  },
  {
    bg: "bg-lime-50/70 hover:bg-lime-100/90",
    border: "border-l-lime-500",
    badge: "bg-lime-100 text-lime-900 border-lime-300",
  },
  {
    bg: "bg-fuchsia-50/70 hover:bg-fuchsia-100/90",
    border: "border-l-fuchsia-500",
    badge: "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300",
  },
  {
    bg: "bg-rose-50/60 hover:bg-rose-100/80",
    border: "border-l-rose-500",
    badge: "bg-rose-100 text-rose-900 border-rose-300",
  },
  {
    bg: "bg-slate-50/70 hover:bg-slate-100/90",
    border: "border-l-slate-500",
    badge: "bg-slate-100 text-slate-900 border-slate-300",
  },
];

function getWarnaKelas(namaKelas) {
  if (!namaKelas) return PALET_WARNA_KELAS[0];
  let hash = 0;
  const clean = String(namaKelas).trim().toUpperCase();
  for (let i = 0; i < clean.length; i++) {
    hash = clean.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % PALET_WARNA_KELAS.length;
  return PALET_WARNA_KELAS[index];
}

function normalisasiKunciHpUi(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export default function TabKelolaUjian({
  user,
  daftarMapelGuru = [],
  onClose,
}) {
  // Mode Admin Asesmen (Super Admin Ujian)
  const [isAdminAsesmen, setIsAdminAsesmen] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem("is_admin_asesmen") === "true";
    } catch {
      return false;
    }
  });
  const [pinAdminAsesmen, setPinAdminAsesmen] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return sessionStorage.getItem("pin_admin_asesmen") || "";
    } catch {
      return "";
    }
  });
  const [showModalPin, setShowModalPin] = useState(false);
  const [inputPin, setInputPin] = useState("");
  const [pinError, setPinError] = useState("");

  // Sub-tab: "ujian" (Sheet UJIAN) | "monitoring" (Database Siswa & Pelanggaran)
  const [subTab, setSubTab] = useState("ujian");

  // State Sheet UJIAN
  const [daftarUjian, setDaftarUjian] = useState([]);
  const [loadingUjian, setLoadingUjian] = useState(false);

  // Filter Sheet UJIAN
  const [filterUjianKelas, setFilterUjianKelas] = useState("SEMUA");
  const [filterUjianMapel, setFilterUjianMapel] = useState("");
  const [filterUjianTampil, setFilterUjianTampil] = useState("SEMUA"); // SEMUA | TAMPIL | HIDE

  // Form Tambah Ujian Terpisah
  const [modalTambahOpen, setModalTambahOpen] = useState(false);
  const [selectedMapelOption, setSelectedMapelOption] = useState("");
  const [daftarSemuaGuru, setDaftarSemuaGuru] = useState([]);
  const [formTambah, setFormTambah] = useState({
    kelas: "",
    mapel: "",
    token: "",
    link: "",
    kodeKirim: "",
    sheet_respon_url: "",
    id_guru: "",
    nama_guru: "",
  });

  // Form Edit Ujian Terpisah
  const [modalEditOpen, setModalEditOpen] = useState(false);
  const [formEdit, setFormEdit] = useState({
    rowIndex: null,
    kelasLama: "",
    mapelLama: "",
    kelas: "",
    mapel: "",
    token: "",
    link: "",
    kodeKirim: "",
    guru: "",
    sheet_respon_url: "",
    id_guru: "",
    nama_guru: "",
  });

  // State Database Siswa
  const [daftarSiswa, setDaftarSiswa] = useState([]);
  const [hpLockPolicy, setHpLockPolicy] = useState({
    global: false,
    sessions: [],
    students: [],
  });
  const [loadingSiswa, setLoadingSiswa] = useState(false);
  const [loadingRekap, setLoadingRekap] = useState(false);
  const [initialLoadProgress, setInitialLoadProgress] = useState(0);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const initialLoadStepsRef = useRef(new Set());

  // Filter Multi-Kriteria Database Siswa
  const [filterKelas, setFilterKelas] = useState("SEMUA");
  const [filterMapelSiswa, setFilterMapelSiswa] = useState("SEMUA");
  const [filterNamaSiswa, setFilterNamaSiswa] = useState("");
  const [filterIdSiswa, setFilterIdSiswa] = useState("");
  const [filterPelanggaran, setFilterPelanggaran] = useState("SEMUA"); // "SEMUA" | "MELANGGAR" | "BERSIH" | "TERBANYAK"
  const [sortOrder, setSortOrder] = useState("asc"); // "asc" | "desc"
  const [responList, setResponList] = useState([]);
  const [showPrintRekapModal, setShowPrintRekapModal] = useState(false);

  // Pagination untuk ribuan siswa
  const [pageSize, setPageSize] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);

  // Status Alerts & Actions
  const [actionLoading, setActionLoading] = useState(false);
  const [suksesMsg, setSuksesMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [auditSyncNotice, setAuditSyncNotice] = useState("");

  // Modal Kirim Pesan Massal
  const [showPesanModal, setShowPesanModal] = useState(false);
  const [pesanInput, setPesanInput] = useState("");
  const [targetPesan, setTargetPesan] = useState({
    tipe: "kelas",
    kelas: "SEMUA",
    nama: "",
  });

  const completeInitialLoadStep = useCallback((step) => {
    const steps = initialLoadStepsRef.current;
    if (steps.has(step)) return;

    steps.add(step);
    setInitialLoadProgress(Math.round((steps.size / 3) * 100));
    if (steps.size === 3) setInitialLoadComplete(true);
  }, []);

  // 1. Muat Data Sheet UJIAN
  const loadUjian = useCallback(async () => {
    setLoadingUjian(true);
    setErrorMsg("");
    try {
      const [res, resG] = await Promise.all([
        fetchDaftarUjian(),
        getGuru().catch(() => null),
      ]);
      if (res.status === "success" && Array.isArray(res.data)) {
        setDaftarUjian(res.data);
      } else {
        setErrorMsg(res.message || "Gagal memuat sheet UJIAN");
      }
      if (resG && Array.isArray(resG.data)) {
        setDaftarSemuaGuru(resG.data);
      }
    } catch (e) {
      setErrorMsg("Koneksi gagal: " + e.message);
    } finally {
      setLoadingUjian(false);
      completeInitialLoadStep("ujian");
    }
  }, [completeInitialLoadStep]);

  // 2. Muat Database Siswa & Rekap Respon Ujian
  const loadSiswa = useCallback(async (forceRefresh = false, syncAudit = false) => {
    setLoadingSiswa(true);
    setLoadingRekap(true);
    if (syncAudit) setAuditSyncNotice("");
    let dataAudit = null;
    try {
      const rekapPromise = fetchRekapNilaiUjian({
        refresh: forceRefresh,
      });
      const resSiswa = await fetchSemuaSiswaAsesmen();
      completeInitialLoadStep("siswa");
      if (resSiswa.status === "success" && Array.isArray(resSiswa.data)) {
        setDaftarSiswa(resSiswa.data);
        setHpLockPolicy(
          resSiswa.lock_hp || { global: false, sessions: [], students: [] },
        );
      } else {
        setErrorMsg(resSiswa.message || "Gagal memuat data database siswa");
        await rekapPromise;
        completeInitialLoadStep("rekap");
        if (syncAudit) {
          setAuditSyncNotice(
            "Audit L-N belum disinkronkan: data siswa gagal dimuat.",
          );
        }
        return;
      }

      setLoadingSiswa(false);
      setErrorMsg("");

      const resRekap = await rekapPromise;
      completeInitialLoadStep("rekap");
      // Jika pengambilan nilai gagal, data nilai yang sudah tampil tidak dikosongkan
      if (
        resRekap &&
        resRekap.status === "success" &&
        Array.isArray(resRekap.data || resRekap.responses)
      ) {
        const responses = resRekap.data || resRekap.responses || [];
        setResponList(responses);
        if (resSiswa.status === "success" && Array.isArray(resSiswa.data)) {
          dataAudit = {
            siswa: resSiswa.data,
            responses,
            diagnostics: resRekap.diagnostics || {},
          };
        }
      } else {
        setErrorMsg(
          resRekap?.message || "Gagal memuat rekap nilai dari sheet respon.",
        );
        if (syncAudit) {
          setAuditSyncNotice(
            "Audit L-N belum disinkronkan: sheet respon gagal dimuat.",
          );
        }
      }
    } catch (e) {
      setErrorMsg("Koneksi gagal: " + e.message);
    } finally {
      setLoadingSiswa(false);
      setLoadingRekap(false);
      completeInitialLoadStep("siswa");
      completeInitialLoadStep("rekap");
    }

    if (!syncAudit) return;

    if (!dataAudit) {
      return;
    }

    const diagnostics = dataAudit.diagnostics;
    const namaFormTidakTerdeteksi = (diagnostics.peringatan || []).some(
      (item) =>
        String(item.pesan || "")
          .toLowerCase()
          .includes('kolom "nama" tidak ditemukan'),
    );
    if (
      !(diagnostics.sheetDibaca > 0) ||
      diagnostics.ujianError ||
      (diagnostics.gagalBaca || []).length > 0 ||
      namaFormTidakTerdeteksi
    ) {
      setAuditSyncNotice(
        "Audit L-N tidak disinkronkan karena ada sheet respon yang belum berhasil dibaca lengkap.",
      );
      return;
    }

    const semuaSumberLengkap =
      (diagnostics.tanpaLink || []).length === 0 &&
      (diagnostics.linkTidakValid || []).length === 0;
    const hasilDeteksi = deteksiJoki(dataAudit.siswa, dataAudit.responses);
    const semuaAudit = buatPayloadSinkronAuditForm(
      dataAudit.siswa,
      dataAudit.responses,
      "",
      hasilDeteksi,
    );
    const siswaUntukSinkron = semuaSumberLengkap
      ? semuaAudit.map((item) =>
          item.jumlah_respon === 0
            ? { ...item, ket_nilai: "BELUM UJIAN | Semua Mapel" }
            : item,
        )
      : semuaAudit.filter((item) => item.jumlah_respon > 0);
    const siswaValid = siswaUntukSinkron.filter((siswa) =>
      String(siswa.kelas || "").trim(),
    );

    if (siswaValid.length === 0) {
      setAuditSyncNotice(
        "Tidak ada respon siswa yang dapat dipetakan ke kelas untuk sinkronisasi L-N.",
      );
      return;
    }

    setLoadingRekap(true);
    setAuditSyncNotice("Sedang menyinkronkan ringkasan respon ke kolom L-N...");
    let updated = 0;
    let tidakDitemukan = 0;
    const gagal = [];
    try {
      for (let start = 0; start < siswaValid.length; start += 500) {
        const hasil = await sinkronkanAuditFormDatabase({
          kelas: "SEMUA",
          mapel: "Semua Mapel",
          siswa: siswaValid.slice(start, start + 500),
        });
        if (hasil?.status !== "success") {
          gagal.push(hasil?.message || "respons server tidak valid");
          continue;
        }
        updated += hasil.updated || 0;
        tidakDitemukan += Array.isArray(hasil.tidakDitemukan)
          ? hasil.tidakDitemukan.length
          : 0;
      }

      if (gagal.length > 0) {
        setAuditSyncNotice(
          `Audit L-N diperbarui untuk ${updated} siswa; sebagian batch gagal: ${gagal.slice(0, 3).join("; ")}`,
        );
        return;
      }

      setAuditSyncNotice(
        `Audit L-N diperbarui untuk ${updated} siswa; ${tidakDitemukan} data tidak cocok. Untuk semua mapel ditampilkan respon pertama yang tercatat; identitas pengirim tidak terverifikasi.`,
      );
      const terbaru = await fetchSemuaSiswaAsesmen();
      if (terbaru?.status === "success" && Array.isArray(terbaru.data)) {
        setDaftarSiswa(terbaru.data);
      }
    } catch (e) {
      setAuditSyncNotice(
        `Sinkronisasi audit L-N gagal: ${e?.message || "kesalahan tidak diketahui"}`,
      );
    } finally {
      setLoadingRekap(false);
    }
  }, [completeInitialLoadStep]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadUjian();
      loadSiswa();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadUjian, loadSiswa]);

  // Daftar Unik Opsi Mapel & Kelas yang Diajar Guru Ini
  const opsiMapelGuru = useMemo(() => {
    if (!Array.isArray(daftarMapelGuru)) return [];
    return daftarMapelGuru
      .filter((m) => m && (m.kelas || m.namaMapel))
      .map((m) => ({
        kelas: String(m.kelas || "")
          .trim()
          .toUpperCase(),
        namaMapel: String(m.namaMapel || "")
          .trim()
          .toUpperCase(),
        idMapel: m.idMapel,
      }));
  }, [daftarMapelGuru]);

  // Handler Verifikasi PIN Admin Asesmen
  const handleVerifyPin = async (e) => {
    e.preventDefault();
    setPinError("");
    setActionLoading(true);
    try {
      const res = await verifyPinAdminAsesmen(inputPin);
      if (res.status === "success" && res.isAdmin) {
        setIsAdminAsesmen(true);
        setPinAdminAsesmen(inputPin);
        try {
          sessionStorage.setItem("is_admin_asesmen", "true");
          sessionStorage.setItem("pin_admin_asesmen", inputPin);
        } catch {}
        setShowModalPin(false);
        setInputPin("");
        setSuksesMsg(
          "Selamat datang, Admin Asesmen! Anda memiliki akses penuh.",
        );
      } else {
        setPinError(res.message || "Kode khusus salah!");
      }
    } catch (err) {
      setPinError("Gagal verifikasi: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogoutAdmin = () => {
    setIsAdminAsesmen(false);
    setPinAdminAsesmen("");
    setSubTab("ujian");
    try {
      sessionStorage.removeItem("is_admin_asesmen");
      sessionStorage.removeItem("pin_admin_asesmen");
    } catch {}
    setSuksesMsg("Mode Admin Asesmen dinonaktifkan.");
  };

  // Helper cek apakah guru berhak mengelola ujian tertentu
  const canManageUjian = useCallback(
    (item) => {
      if (isAdminAsesmen) return true;
      if (!item) return false;

      // Jika belum ada pembuatnya, guru mapel boleh mengeditnya
      if (!item.guru || item.guru === "-" || item.guru === "") return true;

      const pembuat = item.guru.toLowerCase();
      const uNama = (user?.nama || "").toLowerCase().trim();
      const uId = (user?.id || "").toString().toLowerCase().trim();

      if (uId && pembuat.includes(uId)) return true;
      if (uNama && pembuat.includes(uNama)) return true;

      return false;
    },
    [isAdminAsesmen, user],
  );

  // List Unik Kelas dari data siswa & data ujian
  const uniqueKelasList = useMemo(() => {
    const setKelas = new Set();
    daftarUjian.forEach((u) => {
      if (u.kls) setKelas.add(u.kls.trim().toUpperCase());
    });
    daftarSiswa.forEach((s) => {
      if (s.kelas) setKelas.add(s.kelas.trim().toUpperCase());
    });
    return Array.from(setKelas).sort();
  }, [daftarUjian, daftarSiswa]);

  // List Unik Mapel dari data ujian
  const uniqueUjianMapelList = useMemo(() => {
    const setMapel = new Set();
    daftarUjian.forEach((u) => {
      if (u.mpl) setMapel.add(u.mpl.trim().toUpperCase());
    });
    return Array.from(setMapel).sort();
  }, [daftarUjian]);

  // 1. FILTER DAFTAR UJIAN (Sheet UJIAN)
  const filteredUjian = useMemo(() => {
    return daftarUjian.filter((u) => {
      const matchKls =
        filterUjianKelas === "SEMUA" ||
        (u.kls || "").trim().toUpperCase() === filterUjianKelas;

      if (!matchKls) return false;

      if (filterUjianTampil === "TAMPIL" && u.tampil === false) return false;
      if (filterUjianTampil === "HIDE" && u.tampil !== false) return false;

      if (!filterUjianMapel.trim()) return true;
      const q = filterUjianMapel.toLowerCase();
      return (
        (u.mpl || "").toLowerCase().includes(q) ||
        (u.token || "").toLowerCase().includes(q)
      );
    });
  }, [daftarUjian, filterUjianKelas, filterUjianMapel, filterUjianTampil]);

  // 2. FILTER MULTI-KRITERIA DATABASE SISWA
  const filteredSiswa = useMemo(() => {
    let result = daftarSiswa.filter((s) => {
      // Filter Kelas
      if (filterKelas !== "SEMUA") {
        if ((s.kelas || "").trim().toUpperCase() !== filterKelas) return false;
      }

      // Filter Nama
      if (filterNamaSiswa.trim()) {
        const qNama = filterNamaSiswa.toLowerCase();
        if (!(s.nama || "").toLowerCase().includes(qNama)) return false;
      }

      // Filter ID Siswa
      if (filterIdSiswa.trim()) {
        const qId = filterIdSiswa.toLowerCase();
        if (!(s.id_siswa || "").toLowerCase().includes(qId)) return false;
      }

      // Filter Status Pelanggaran
      if (filterPelanggaran === "MELANGGAR") {
        if (!s.pelanggaran || s.pelanggaran <= 0) return false;
      } else if (filterPelanggaran === "BERSIH") {
        if (s.pelanggaran && s.pelanggaran > 0) return false;
      }

      return true;
    });

    // Pengurutan / Sortir
    if (filterPelanggaran === "TERBANYAK") {
      result.sort((a, b) => (b.pelanggaran || 0) - (a.pelanggaran || 0));
    } else if (sortOrder === "desc") {
      result.reverse();
    }

    return result;
  }, [
    daftarSiswa,
    filterKelas,
    filterNamaSiswa,
    filterIdSiswa,
    filterPelanggaran,
    sortOrder,
  ]);

  const kunciSesiAktif = (hpLockPolicy.sessions || []).some(
    (session) =>
      normalisasiKunciHpUi(session.kelas) ===
        normalisasiKunciHpUi(filterKelas) &&
      normalisasiKunciHpUi(session.mapel) ===
        normalisasiKunciHpUi(filterMapelSiswa),
  );

  // Deteksi joki: semua siswa & respon, mapel mengikuti filter mapel
  const deteksi = useMemo(
    () =>
      deteksiJoki(
        daftarSiswa,
        responList,
        filterMapelSiswa !== "SEMUA" ? filterMapelSiswa : "",
      ),
    [daftarSiswa, responList, filterMapelSiswa],
  );

  // Hanya kasus yang melibatkan siswa pada hasil filter saat ini
  const kasusTampil = useMemo(() => {
    const kunci = new Set(filteredSiswa.map((s) => kunciSiswaAsesmen(s)));
    return deteksi.kasus.filter(
      (k) => kunci.has(k.korban.key) || (k.pelaku && kunci.has(k.pelaku.key)),
    );
  }, [deteksi, filteredSiswa]);

  // Statistik Keseluruhan
  const statsSiswa = useMemo(() => {
    let pelanggar = 0;
    let totalPelanggaran = 0;
    let pengaduan = 0;

    filteredSiswa.forEach((s) => {
      if (s.pelanggaran > 0) {
        pelanggar++;
        totalPelanggaran += s.pelanggaran;
      }
      if (s.pengaduan) pengaduan++;
    });

    return {
      total: filteredSiswa.length,
      pelanggar,
      totalPelanggaran,
      pengaduan,
    };
  }, [filteredSiswa]);

  // Pagination Slice
  const totalPages = Math.ceil(filteredSiswa.length / pageSize) || 1;
  const paginatedSiswa = useMemo(() => {
    if (pageSize >= 9999) return filteredSiswa;
    const start = (currentPage - 1) * pageSize;
    return filteredSiswa.slice(start, start + pageSize);
  }, [filteredSiswa, currentPage, pageSize]);

  // Reset page saat filter berubah
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
    }, 0);
    return () => clearTimeout(timer);
  }, [
    filterKelas,
    filterNamaSiswa,
    filterIdSiswa,
    filterPelanggaran,
    pageSize,
  ]);

  // --- 1. AKSI TAMBAH UJIAN (APPEND BARU) ---
  const handleOpenTambahUjian = () => {
    setSelectedMapelOption("");
    setFormTambah({
      kelas: "",
      mapel: "",
      token: "",
      link: "",
      kodeKirim: "",
      sheet_respon_url: "",
      id_guru: user?.id || "",
      nama_guru: user?.nama || "Guru",
    });
    setModalTambahOpen(true);
  };

  const handleSubmitTambah = async (e) => {
    e.preventDefault();
    if (!formTambah.kelas.trim() || !formTambah.mapel.trim()) {
      alert("Kelas dan Mapel wajib dipilih atau diisi!");
      return;
    }

    setActionLoading(true);
    try {
      const res = await tambahDataUjian({
        ...formTambah,
        id_guru: formTambah.id_guru || user?.id || "",
        nama_guru: formTambah.nama_guru || user?.nama || "Guru",
        sheet_respon_url: formTambah.sheet_respon_url || "",
        pin_admin: pinAdminAsesmen,
      });

      if (res.status === "success") {
        setSuksesMsg(res.message || "Ujian baru berhasil ditambahkan!");
        setModalTambahOpen(false);
        loadUjian();
      } else {
        setErrorMsg(res.message || "Gagal menambahkan ujian");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // --- 2. AKSI EDIT UJIAN (HANYA UPDATE BARIS LAMA, TIDAK MENAMBAH BARIS) ---
  const handleOpenEditUjian = (item, idx) => {
    if (!canManageUjian(item)) {
      alert(
        `Akses Ditolak!\nUjian ini dibuat oleh: ${item.guru || "Guru Lain"}.\n\nAnda hanya dapat mengedit ujian buatan Anda sendiri, kecuali memasukkan Kode Admin Asesmen.`,
      );
      return;
    }

    const rowExact = item.rowIndex || idx + 2;
    setFormEdit({
      rowIndex: rowExact,
      kelasLama: item.kls,
      mapelLama: item.mpl,
      kelas: item.kls,
      mapel: item.mpl,
      token: item.token || "",
      link: item.link || "",
      kodeKirim: item.kodeKirim || "",
      guru: item.guru || "",
      sheet_respon_url: item.sheet_respon_url || "",
      id_guru: user?.id || "",
      nama_guru: item.guru || user?.nama || "Guru",
    });
    setModalEditOpen(true);
  };

  const handleSubmitEdit = async (e) => {
    e.preventDefault();
    if (!formEdit.kelas.trim() || !formEdit.mapel.trim()) {
      alert("Kelas dan Mapel wajib diisi!");
      return;
    }

    setActionLoading(true);
    try {
      const res = await editDataUjian({
        ...formEdit,
        id_guru: formEdit.id_guru || user?.id || "",
        nama_guru: formEdit.nama_guru || user?.nama || "Guru",
        sheet_respon_url: formEdit.sheet_respon_url || "",
        pin_admin: pinAdminAsesmen,
      });

      if (res.status === "success") {
        setSuksesMsg(
          res.message || `Baris ${formEdit.rowIndex} berhasil diperbarui!`,
        );
        setModalEditOpen(false);
        loadUjian();
      } else {
        setErrorMsg(res.message || "Gagal mengedit ujian");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // --- 2b. SEMBUNYIKAN / MUNCULKAN SESI UJIAN DARI SISWA ---
  const kirimTampil = async (item, idx, tampil) => {
    return aturTampilSesiUjian({
      rowIndex: item.rowIndex || idx + 2,
      kelas: item.kls,
      mapel: item.mpl,
      tampil,
      id_guru: user?.id || "",
      nama_guru: user?.nama || "Guru",
      pin_admin: pinAdminAsesmen,
    });
  };

  const handleToggleTampil = async (item, idx) => {
    if (!canManageUjian(item)) return;
    const tampilBaru = item.tampil === false; // yang tersembunyi -> dimunculkan
    setActionLoading(true);
    try {
      const res = await kirimTampil(item, idx, tampilBaru);
      if (res.status === "success") {
        setSuksesMsg(
          res.message ||
            (tampilBaru ? "Sesi dimunculkan" : "Sesi disembunyikan"),
        );
        loadUjian();
      } else {
        setErrorMsg(res.message || "Gagal mengubah tampilan sesi");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Massal: semua sesi hasil filter (mis. sembunyikan semua, lalu munculkan sesuai jadwal hari ini)
  const handleTampilMassal = async (tampilBaru) => {
    const target = filteredUjian.filter(
      (u) => canManageUjian(u) && (u.tampil !== false) !== tampilBaru,
    );
    if (target.length === 0) {
      alert("Tidak ada sesi yang perlu diubah pada hasil filter ini.");
      return;
    }
    if (
      !confirm(
        `${tampilBaru ? "Munculkan" : "Sembunyikan"} ${target.length} sesi ujian (hasil filter saat ini) ${tampilBaru ? "untuk" : "dari"} siswa?`,
      )
    )
      return;
    setActionLoading(true);
    let gagal = 0;
    try {
      for (const u of target) {
        const idx = daftarUjian.indexOf(u);
        const res = await kirimTampil(u, idx, tampilBaru);
        if (res.status !== "success") gagal++;
      }
      if (gagal) setErrorMsg(`${gagal} sesi gagal diubah.`);
      else
        setSuksesMsg(
          `${target.length} sesi berhasil ${tampilBaru ? "dimunculkan" : "disembunyikan"}.`,
        );
      loadUjian();
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // --- 3. AKSI HAPUS UJIAN ---
  const handleHapusUjian = async (item, idx) => {
    if (!canManageUjian(item)) {
      alert(
        `Akses Ditolak!\nUjian ini dibuat oleh: ${item.guru || "Guru Lain"}.\n\nHanya pembuat ujian atau Admin Asesmen yang dapat menghapusnya.`,
      );
      return;
    }

    const rowExact = item.rowIndex || idx + 2;
    if (
      !confirm(
        `Hapus ujian baris ke-${rowExact} (${item.kls} - ${item.mpl})?\n\nTindakan ini akan menghapus baris dari sheet UJIAN!`,
      )
    )
      return;

    setActionLoading(true);
    try {
      const res = await hapusDataUjian({
        rowIndex: rowExact,
        kelas: item.kls,
        mapel: item.mpl,
        id_guru: user?.id || "",
        nama_guru: user?.nama || "Guru",
        pin_admin: pinAdminAsesmen,
      });

      if (res.status === "success") {
        setSuksesMsg(res.message || "Ujian berhasil dihapus");
        loadUjian();
      } else {
        setErrorMsg(res.message || "Gagal menghapus ujian");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // --- 4. AKSI DATABASE SISWA ---
  const handleResetPelanggaranSiswa = async (s) => {
    if (!confirm(`Reset pelanggaran ${s.nama || s.id_siswa} ke 0?`)) return;
    setActionLoading(true);
    try {
      const res = await resetPelanggaranSiswa({
        id_siswa: s.id_siswa,
        nama: s.nama,
        kelas: s.kelas,
        id_guru: user?.id || "",
        pin_admin: pinAdminAsesmen,
      });
      if (res.status === "success") {
        setSuksesMsg(`Pelanggaran ${s.nama} berhasil direset ke 0!`);
        loadSiswa();
      } else {
        setErrorMsg(res.message || "Gagal mereset pelanggaran");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPelanggaranMassal = async () => {
    const scopeLabel =
      filterKelas === "SEMUA"
        ? "SELURUH SISWA DI SEMUA KELAS TERFILTER"
        : `SELURUH SISWA KELAS ${filterKelas}`;
    if (
      !confirm(
        `Apakah Anda yakin ingin mereset SEMUA pelanggaran untuk ${scopeLabel} menjadi 0?`,
      )
    )
      return;

    setActionLoading(true);
    try {
      const res = await resetPelanggaranSiswa({
        kelas: filterKelas,
        id_guru: user?.id || "",
        pin_admin: pinAdminAsesmen,
      });
      if (res.status === "success") {
        setSuksesMsg(res.message || "Pelanggaran massal berhasil direset!");
        loadSiswa();
      } else {
        setErrorMsg(res.message || "Gagal mereset massal");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Aksi Reset Perangkat HP Siswa (Admin/Guru)
  const handleResetDeviceSiswa = async (s) => {
    if (
      !confirm(
        `Reset sesi perangkat untuk ${s.nama || s.id_siswa}?\nSiswa akan diizinkan login di HP/perangkat baru.`,
      )
    )
      return;

    setActionLoading(true);
    try {
      const res = await resetDeviceSiswa({
        id_siswa: s.id_siswa,
        nama: s.nama,
        kelas: s.kelas,
        id_guru: user?.id || "",
        pin_admin: pinAdminAsesmen,
      });
      if (res.status === "success") {
        setSuksesMsg(
          `Perangkat ${s.nama} berhasil direset! Siswa dapat login di HP baru.`,
        );
        loadSiswa();
      } else {
        setErrorMsg(res.message || "Gagal mereset perangkat");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleAturKunciHp = async (scope, enabled, siswa) => {
    const pinAdmin = pinAdminAsesmen || "";
    if ((scope === "global" || scope === "all") && !pinAdmin) {
      setErrorMsg(
        "Aktifkan Mode Admin Asesmen untuk mengubah kebijakan kunci HP global.",
      );
      return;
    }

    if (
      scope === "session" &&
      (filterKelas === "SEMUA" || filterMapelSiswa === "SEMUA")
    ) {
      setErrorMsg("Pilih satu kelas dan satu mapel untuk mengatur kunci sesi.");
      return;
    }

    const confirmation =
      scope === "all"
        ? "Matikan kunci HP untuk semua ujian, hapus semua ikatan perangkat aktif, dan hapus aturan kelas/siswa? Riwayat sesi tetap disimpan."
        : scope === "global"
          ? "Aktifkan kunci HP untuk semua siswa dan semua sesi ujian?"
          : scope === "session"
            ? `${enabled ? "Aktifkan" : "Nonaktifkan"} kunci HP untuk ${filterKelas} - ${filterMapelSiswa}?`
            : `${enabled ? "Aktifkan" : "Nonaktifkan"} kunci HP untuk ${siswa?.nama || siswa?.id_siswa}?`;
    if (!confirm(confirmation)) return;

    setActionLoading(true);
    setErrorMsg("");
    try {
      const res = await aturKebijakanKunciHp({
        scope,
        enabled,
        kelas: scope === "session" ? filterKelas : "",
        mapel: scope === "session" ? filterMapelSiswa : "",
        id_siswa: scope === "student" ? siswa?.id_siswa : "",
        id_guru: user?.id || "",
        pin_admin: pinAdmin,
      });
      if (res.status !== "success") {
        setErrorMsg(res.message || "Gagal mengubah kebijakan kunci HP.");
        return;
      }

      setHpLockPolicy(
        res.lock_hp || { global: false, sessions: [], students: [] },
      );
      setSuksesMsg(res.message || "Kebijakan kunci HP berhasil diperbarui.");

      const latest = await fetchSemuaSiswaAsesmen();
      if (latest.status === "success" && Array.isArray(latest.data)) {
        setDaftarSiswa(latest.data);
        setHpLockPolicy(
          latest.lock_hp || res.lock_hp || {
            global: false,
            sessions: [],
            students: [],
          },
        );
      } else {
        setErrorMsg(
          latest.message || "Kebijakan tersimpan, tetapi data siswa gagal dimuat ulang.",
        );
      }
    } catch (err) {
      setErrorMsg("Gagal mengubah kebijakan kunci HP: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleHapusAkunSiswa = async (s) => {
    const konfirmasi = confirm(
      `⚠️ RESET / HAPUS AKUN SISWA:\n\nNama: ${s.nama || "(Kosong)"}\nKelas: ${s.kelas || "-"}\nID Siswa: ${s.id_siswa}\n\nData nama, kelas, pesan, sesi, dan kunci perangkat akan dikosongkan, namun ID Siswa (${s.id_siswa}) tetap dipertahankan di database agar siswa dapat mendaftar ulang.\n\nLanjutkan?`,
    );
    if (!konfirmasi) return;

    setActionLoading(true);
    try {
      const res = await hapusAkunSiswaAsesmen(
        s.id_siswa,
        pinAdminAsesmen,
        s.nama,
        s.kelas,
      );
      if (res.status === "success") {
        setSuksesMsg(
          `Akun siswa ${s.nama || s.id_siswa} berhasil direset! ID tetap tersimpan di database.`,
        );
        loadSiswa();
      } else {
        setErrorMsg(res.message || "Gagal mereset akun siswa");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleKirimPesanSubmit = async (e) => {
    e.preventDefault();
    if (!pesanInput.trim()) return;

    setActionLoading(true);
    try {
      const res = await kirimPesanUjian({
        kelas: targetPesan.kelas,
        nama: targetPesan.nama,
        pesan: pesanInput.trim(),
        id_guru: user?.id || "",
        pin_admin: pinAdminAsesmen,
      });
      if (res.status === "success") {
        setSuksesMsg(res.message || "Pesan berhasil dikirim!");
        setShowPesanModal(false);
        setPesanInput("");
        loadSiswa();
      } else {
        setErrorMsg(res.message || "Gagal mengirim pesan");
      }
    } catch (err) {
      setErrorMsg("Error: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn pb-8 text-slate-800">
      {/* BANNER UTAMA */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 p-3 sm:p-5 text-white shadow-xl border border-blue-900/50">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          <div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap mb-1 sm:mb-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] sm:text-xs font-bold uppercase tracking-wider border border-amber-400/30">
                🛡️ Pusat Kendali Asesmen
              </span>
              {isAdminAsesmen ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-yellow-400 to-amber-500 text-amber-950 text-[10px] sm:text-xs font-black shadow-xs border border-yellow-200">
                  👑 ADMIN AKTIF
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-blue-200 text-[10px] sm:text-xs font-semibold border border-white/15">
                  👤 {user?.nama || "Guru"}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-xl font-black tracking-tight text-white leading-tight">
              Sistem Asesmen & Ujian
            </h2>
            <p className="text-[10px] sm:text-xs text-blue-200 mt-0.5 hidden sm:block">
              Tampilan responsif & padat untuk ribuan peserta ujian dengan
              pewarnaan kelas otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!isAdminAsesmen ? (
              <button
                onClick={() => {
                  setInputPin("");
                  setPinError("");
                  setShowModalPin(true);
                }}
                className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-black shadow-xs active:scale-95 transition-all flex items-center gap-1 border border-amber-300/40 cursor-pointer"
                title="Masuk sebagai Admin Asesmen"
              >
                <span>🔑</span>
                <span className="hidden sm:inline">Masuk Admin Asesmen</span>
                <span className="sm:hidden">Admin Asesmen</span>
              </button>
            ) : (
              <button
                onClick={handleLogoutAdmin}
                className="rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-400/30 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
              >
                <span>🚪</span>
                <span className="hidden sm:inline">Keluar Admin</span>
              </button>
            )}

            <button
              onClick={() => {
                loadUjian();
                loadSiswa(true, true);
              }}
              disabled={
                loadingUjian || loadingSiswa || loadingRekap || actionLoading
              }
              className="rounded-xl bg-white/10 hover:bg-white/20 text-white px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-bold backdrop-blur-xs border border-white/20 transition-all flex items-center gap-1 active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Refresh Data"
            >
              <span className={loadingRekap ? "animate-spin" : ""}>🔄</span>
              <span className="hidden sm:inline">
                {loadingRekap ? "Memuat..." : "Refresh"}
              </span>
            </button>

            {onClose && (
              <button
                onClick={onClose}
                className="rounded-xl bg-white/15 hover:bg-white/25 text-white px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-black transition-all cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* NAVIGASI SUB-TAB */}
        <div className="mt-2.5 sm:mt-4 flex flex-wrap gap-1.5 sm:gap-2 border-t border-white/10 pt-2.5 sm:pt-3">
          <button
            onClick={() => setSubTab("ujian")}
            className={`rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-black transition-all flex items-center gap-1 shadow-xs cursor-pointer ${
              subTab === "ujian"
                ? "bg-amber-400 text-amber-950 shadow-amber-400/30 scale-102"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <span>📑</span>
            <span className="hidden sm:inline">
              Sheet UJIAN ({filteredUjian.length} Sesi)
            </span>
            <span className="sm:hidden">
              Sesi Ujian ({filteredUjian.length})
            </span>
          </button>

          {isAdminAsesmen && (
            <button
              onClick={() => setSubTab("monitoring")}
              className={`rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-black transition-all flex items-center gap-1 shadow-xs cursor-pointer ${
                subTab === "monitoring"
                  ? "bg-amber-400 text-amber-950 shadow-amber-400/30 scale-102"
                  : "bg-white/10 text-white hover:bg-white/20"
              }`}
            >
              <span>🛡️</span>
              <span className="hidden sm:inline">
                Monitoring Database Siswa ({filteredSiswa.length} Siswa)
              </span>
              <span className="sm:hidden">
                Monitoring Siswa ({filteredSiswa.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {!initialLoadComplete && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3 shadow-sm">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <p className="text-xs font-bold text-blue-900">
              Memuat data Pantauan Admin
            </p>
            <span className="text-xs font-black tabular-nums text-blue-800">
              {initialLoadProgress}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Progres tahap pemuatan Pantauan Admin"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={initialLoadProgress}
            className="h-2 overflow-hidden rounded-full bg-blue-100"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-[width] duration-300 ease-out"
              style={{ width: `${initialLoadProgress}%` }}
            />
          </div>
          <p className="mt-1.5 text-[10px] text-blue-700">
            Progres berdasarkan tahap: sesi ujian, database siswa, dan rekap
            nilai; bukan persentase unduhan jaringan.
          </p>
        </div>
      )}

      {/* ALERT STATUS */}
      {suksesMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-800 flex items-center justify-between shadow-sm">
          <span>✅ {suksesMsg}</span>
          <button
            onClick={() => setSuksesMsg("")}
            className="text-emerald-700 font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800 flex items-center justify-between shadow-sm">
          <span>⚠️ {errorMsg}</span>
          <button
            onClick={() => setErrorMsg("")}
            className="text-rose-700 font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}
      {auditSyncNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900 shadow-sm"
        >
          {auditSyncNotice}
        </div>
      )}

      {/* ======================================================== */}
      {/* 1. SUB-TAB: DAFTAR SESI UJIAN (FILTER KELAS & MAPEL)    */}
      {/* ======================================================== */}
      {subTab === "ujian" && (
        <div className="space-y-3">
          {/* BARIS FILTER UJIAN */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-slate-700 uppercase">
                  Filter Ujian:
                </span>

                {/* FILTER KELAS */}
                <select
                  value={filterUjianKelas}
                  onChange={(e) => setFilterUjianKelas(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                >
                  <option value="SEMUA">
                    -- Semua Kelas ({daftarUjian.length}) --
                  </option>
                  {uniqueKelasList.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>

                {/* FILTER MAPEL */}
                <input
                  type="text"
                  value={filterUjianMapel}
                  onChange={(e) => setFilterUjianMapel(e.target.value)}
                  placeholder="Cari mapel / token..."
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-amber-500 w-44"
                />

                <select
                  value={filterUjianTampil}
                  onChange={(e) => setFilterUjianTampil(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                  title="Filter berdasarkan status tampil ke siswa"
                >
                  <option value="SEMUA">Semua status</option>
                  <option value="TAMPIL">👁 Tampil</option>
                  <option value="HIDE">🙈 Disembunyikan</option>
                </select>

                {(filterUjianKelas !== "SEMUA" ||
                  filterUjianMapel ||
                  filterUjianTampil !== "SEMUA") && (
                  <button
                    onClick={() => {
                      setFilterUjianKelas("SEMUA");
                      setFilterUjianMapel("");
                      setFilterUjianTampil("SEMUA");
                    }}
                    className="text-[11px] text-rose-600 hover:underline font-bold px-1"
                  >
                    Reset Filter
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => handleTampilMassal(false)}
                  disabled={actionLoading}
                  className="rounded-xl bg-slate-700 hover:bg-slate-800 text-white px-2.5 py-1.5 text-[11px] font-black cursor-pointer disabled:opacity-50"
                  title="Sembunyikan semua sesi hasil filter dari siswa"
                >
                  🙈 Sembunyikan semua
                </button>
                <button
                  onClick={() => handleTampilMassal(true)}
                  disabled={actionLoading}
                  className="rounded-xl bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1.5 text-[11px] font-black cursor-pointer disabled:opacity-50"
                  title="Munculkan semua sesi hasil filter untuk siswa"
                >
                  👁 Munculkan semua
                </button>
                <button
                  onClick={handleOpenTambahUjian}
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-black shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>➕</span>
                  <span className="hidden sm:inline">
                    Tambah Sesi Ujian Baru
                  </span>
                  <span className="sm:hidden">Tambah Sesi</span>
                </button>
              </div>
            </div>

          </div>

          {/* TABEL SESI UJIAN (PADAT & RESPONSIF) */}
          {loadingUjian ? (
            <div className="flex flex-col items-center justify-center py-12 bg-white rounded-2xl border border-slate-200 text-slate-400 gap-2">
              <span className="text-2xl animate-spin">⏳</span>
              <p className="text-xs font-bold">Memuat data Sheet UJIAN...</p>
            </div>
          ) : filteredUjian.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 bg-white rounded-2xl border border-slate-200 text-slate-400 gap-2">
              <span className="text-3xl">📭</span>
              <p className="text-xs font-bold">
                Tidak ada sesi ujian yang cocok dengan filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-[11px] font-black uppercase text-slate-700 border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">Baris</th>
                    <th className="px-3 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5">Mata Pelajaran</th>
                    <th className="px-3 py-2.5">Token</th>
                    <th className="px-3 py-2.5">Link Google Form</th>
                    <th className="px-3 py-2.5 text-center">Kode Kirim</th>
                    <th className="px-3 py-2.5">Pembuat</th>
                    <th className="px-3 py-2.5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredUjian.map((item, idx) => {
                    const rowNumber = item.rowIndex || idx + 2;
                    const canManage = canManageUjian(item);
                    const warna = getWarnaKelas(item.kls);

                    return (
                      <tr
                        key={idx}
                        className={`transition-colors ${warna.bg} ${warna.border} border-l-4 ${item.tampil === false ? "opacity-55" : ""}`}
                      >
                        <td className="px-3 py-2 text-center font-bold text-slate-400">
                          #{rowNumber}
                        </td>
                        <td className="px-3 py-2 font-black">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black border ${warna.badge}`}
                          >
                            {item.kls || "-"}
                          </span>
                          {item.tampil === false && (
                            <span
                              className="ml-1 rounded bg-slate-700 text-white px-1.5 py-0.5 text-[9px] font-black"
                              title="Tidak terlihat/tidak bisa dibuka siswa"
                            >
                              🙈 DISEMBUNYIKAN
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {item.mpl || "-"}
                        </td>
                        <td className="px-3 py-2 font-mono font-black text-emerald-800">
                          <span className="bg-white/80 border border-emerald-300 px-1.5 py-0.5 rounded">
                            {item.token || "-"}
                          </span>
                        </td>
                        <td className="px-3 py-2 max-w-xs truncate">
                          {item.link ? (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline font-semibold block truncate max-w-[170px]"
                              title={item.link}
                            >
                              🔗 {item.link}
                            </a>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-black text-amber-900">
                          {item.kodeKirim || "-"}
                        </td>
                        <td className="px-3 py-2 text-[10px] text-slate-600">
                          {item.guru ? (
                            <span
                              className="truncate block max-w-[130px]"
                              title={item.guru}
                            >
                              👤 {item.guru}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Umum</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {canManage ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => handleToggleTampil(item, idx)}
                                disabled={actionLoading}
                                className={`rounded-lg px-1.5 py-1 sm:px-2 text-[10px] font-bold transition-all shadow-2xs cursor-pointer ${
                                  item.tampil === false
                                    ? "bg-slate-300 hover:bg-slate-400 text-slate-800"
                                    : "bg-sky-600 hover:bg-sky-700 text-white"
                                }`}
                                title={
                                  item.tampil === false
                                    ? "Sesi tersembunyi - klik untuk memunculkan ke siswa"
                                    : "Sesi tampil - klik untuk menyembunyikan dari siswa"
                                }
                              >
                                {item.tampil === false ? "🙈" : "👁"}
                              </button>
                              <button
                                onClick={() => handleOpenEditUjian(item, idx)}
                                disabled={actionLoading}
                                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-1.5 py-1 sm:px-2 sm:py-1 text-[10px] font-bold transition-all shadow-2xs flex items-center gap-0.5 cursor-pointer"
                                title="Edit sesi ujian ini"
                              >
                                <span>✏️</span>
                                <span className="hidden sm:inline">Edit</span>
                              </button>
                              <button
                                onClick={() => handleHapusUjian(item, idx)}
                                disabled={actionLoading}
                                className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-1.5 py-1 sm:px-2 sm:py-1 text-[10px] font-bold transition-all shadow-2xs flex items-center gap-0.5 cursor-pointer"
                                title="Hapus sesi ujian ini"
                              >
                                <span>🗑️</span>
                                <span className="hidden sm:inline">Hapus</span>
                              </button>
                            </div>
                          ) : (
                            <span
                              className="text-[10px] text-slate-400 bg-slate-100 rounded px-1.5 py-0.5 font-semibold cursor-not-allowed"
                              title="Terkunci: Dibuat oleh guru lain"
                            >
                              🔒 Terkunci
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. SUB-TAB: MONITORING DATABASE SISWA                    */}
      {/* ======================================================== */}
      {subTab === "monitoring" && isAdminAsesmen && (
        <div className="space-y-3">
          {/* STATISTIK RINGKAS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                Total Siswa (Hasil Filter)
              </span>
              <span className="text-xl font-black text-slate-800">
                {statsSiswa.total}{" "}
                <span className="text-xs font-normal text-slate-400">
                  / {daftarSiswa.length}
                </span>
              </span>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3 shadow-xs">
              <span className="text-[10px] font-bold text-rose-600 uppercase block">
                Siswa Ada Pelanggaran
              </span>
              <span className="text-xl font-black text-rose-700">
                {statsSiswa.pelanggar}
              </span>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 shadow-xs">
              <span className="text-[10px] font-bold text-amber-700 uppercase block">
                Total Pelanggaran
              </span>
              <span className="text-xl font-black text-amber-800">
                {statsSiswa.totalPelanggaran}
              </span>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 shadow-xs">
              <span className="text-[10px] font-bold text-blue-700 uppercase block">
                Pengaduan Siswa
              </span>
              <span className="text-xl font-black text-blue-800">
                {statsSiswa.pengaduan}
              </span>
            </div>
          </div>

          {/* PANEL MULTI-FILTER LENGKAP: NO, NAMA, KELAS, ID SISWA, PELANGGARAN */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
                <span>🔍</span>
                <span>Filter Pencarian Data Siswa</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setFilterKelas("SEMUA");
                    setFilterMapelSiswa("SEMUA");
                    setFilterNamaSiswa("");
                    setFilterIdSiswa("");
                    setFilterPelanggaran("SEMUA");
                  }}
                  className="text-[11px] text-rose-600 hover:underline font-bold"
                >
                  Reset Semua Filter
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-2.5">
              {/* 1. FILTER KELAS */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Kelas
                </label>
                <select
                  value={filterKelas}
                  onChange={(e) => setFilterKelas(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                >
                  <option value="SEMUA">
                    -- Semua Kelas ({daftarSiswa.length}) --
                  </option>
                  {uniqueKelasList.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>
              </div>

              {/* FILTER MAPEL UJIAN */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Mapel Ujian
                </label>
                <select
                  value={filterMapelSiswa}
                  onChange={(e) => setFilterMapelSiswa(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                >
                  <option value="SEMUA">
                    -- Semua Mapel ({uniqueUjianMapelList.length}) --
                  </option>
                  {uniqueUjianMapelList.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. FILTER NAMA SISWA */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Nama Siswa
                </label>
                <input
                  type="text"
                  value={filterNamaSiswa}
                  onChange={(e) => setFilterNamaSiswa(e.target.value)}
                  placeholder="Ketik nama siswa..."
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              {/* 3. FILTER ID SISWA */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  ID Siswa
                </label>
                <input
                  type="text"
                  value={filterIdSiswa}
                  onChange={(e) => setFilterIdSiswa(e.target.value)}
                  placeholder="Ketik ID siswa..."
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-mono font-medium text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              {/* 4. FILTER STATUS PELANGGARAN */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Pelanggaran
                </label>
                <select
                  value={filterPelanggaran}
                  onChange={(e) => setFilterPelanggaran(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                >
                  <option value="SEMUA">Semua Status</option>
                  <option value="MELANGGAR">⚠️ Melanggar Saja (&gt; 0)</option>
                  <option value="BERSIH">✓ Bersih (0 Pelanggaran)</option>
                  <option value="TERBANYAK">
                    🔥 Urut Pelanggaran Terbanyak
                  </option>
                </select>
              </div>

              {/* 5. URUTAN & BARIS PER HALAMAN */}
              <div>
                <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                  Tampilkan / Halaman
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                  >
                    <option value={50}>50 Baris</option>
                    <option value={100}>100 Baris</option>
                    <option value={250}>250 Baris</option>
                    <option value={9999}>Semua Ribuan</option>
                  </select>
                  <button
                    onClick={() =>
                      setSortOrder(sortOrder === "asc" ? "desc" : "asc")
                    }
                    className="rounded-xl border border-slate-300 px-2 py-1.5 text-xs font-bold bg-slate-50 hover:bg-slate-100 shrink-0"
                    title="Ubah urutan"
                  >
                    {sortOrder === "asc" ? "🔼" : "🔽"}
                  </button>
                </div>
              </div>
            </div>

            {/* TOMBOL AKSI MASSAL KELAS */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
              <span className="text-[11px] text-slate-500 font-medium">
                Ditemukan <b>{filteredSiswa.length}</b> siswa
                {filterKelas !== "SEMUA" && ` pada kelas ${filterKelas}`}.
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setShowPrintRekapModal(true)}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-black transition-all shadow-2xs active:scale-95 flex items-center gap-1 cursor-pointer"
                  title="Cetak Rekap Nilai Siswa ke Dokumen PDF"
                >
                  <span>📄</span>
                  <span className="hidden sm:inline">Rekap Nilai PDF</span>
                  <span className="sm:hidden">Rekap PDF</span>
                </button>

                <button
                  onClick={handleResetPelanggaranMassal}
                  disabled={actionLoading || statsSiswa.totalPelanggaran === 0}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-black transition-all shadow-2xs active:scale-95 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                  title="Reset Pelanggaran Siswa Terfilter"
                >
                  <span>0️⃣</span>
                  <span className="hidden sm:inline">
                    Reset Pelanggaran Terfilter
                  </span>
                  <span className="sm:hidden">Reset 0</span>
                </button>

                <button
                  onClick={() => {
                    setTargetPesan({
                      tipe: "kelas",
                      kelas: filterKelas,
                      nama: "",
                    });
                    setShowPesanModal(true);
                  }}
                  disabled={actionLoading}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-black transition-all shadow-2xs active:scale-95 flex items-center gap-1 cursor-pointer"
                  title={`Broadcast Pesan (${filterKelas})`}
                >
                  <span>💬</span>
                  <span className="hidden sm:inline">
                    Broadcast Pesan ({filterKelas})
                  </span>
                  <span className="sm:hidden">Pesan</span>
                </button>

                <button
                  onClick={() => {
                    setTargetPesan({
                      tipe: "kelas",
                      kelas: filterKelas,
                      nama: "",
                    });
                    setPesanInput("UJIAN DI RESET");
                    setShowPesanModal(true);
                  }}
                  disabled={actionLoading}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-black transition-all shadow-2xs active:scale-95 flex items-center gap-1 cursor-pointer"
                  title={`Reset Ujian Siswa (${filterKelas})`}
                >
                  <span>⚠️</span>
                  <span className="hidden sm:inline">
                    Reset Ujian ({filterKelas})
                  </span>
                  <span className="sm:hidden">Reset Ujian</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase text-slate-700">
                    🔐 Kendali Kunci HP
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Global: {hpLockPolicy.global ? "Aktif" : "Nonaktif"} ·
                    Aturan mapel: {hpLockPolicy.sessions.length} · Siswa:{" "}
                    {hpLockPolicy.students.length}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:justify-end">
                  <button
                    type="button"
                    onClick={() => handleAturKunciHp("global", true)}
                    disabled={actionLoading || hpLockPolicy.global}
                    className="min-h-8 rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-black text-white transition-colors hover:bg-rose-700 disabled:opacity-50 sm:text-[11px]"
                    title="Aktifkan kunci HP untuk semua siswa dan ujian"
                  >
                    {hpLockPolicy.global ? "🔒 Global Aktif" : "🔒 Kunci Global"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAturKunciHp("all", false)}
                    disabled={actionLoading}
                    className="min-h-8 rounded-lg bg-slate-700 px-2.5 py-1 text-[10px] font-black text-white transition-colors hover:bg-slate-800 disabled:opacity-50 sm:text-[11px]"
                    title="Matikan semua aturan dan hapus ikatan HP aktif"
                  >
                    🔓 Matikan & Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAturKunciHp("session", !kunciSesiAktif)}
                    disabled={
                      actionLoading ||
                      hpLockPolicy.global ||
                      filterKelas === "SEMUA" ||
                      filterMapelSiswa === "SEMUA"
                    }
                    className="col-span-2 min-h-8 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-black text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:col-span-1 sm:text-[11px]"
                    title={
                      filterKelas === "SEMUA" || filterMapelSiswa === "SEMUA"
                        ? "Pilih satu kelas dan satu mapel pada filter"
                        : `Atur kunci HP untuk ${filterKelas} - ${filterMapelSiswa}`
                    }
                  >
                    {hpLockPolicy.global
                      ? "🔒 Aktif Global"
                      : kunciSesiAktif
                        ? `🔒 ${filterKelas} · ${filterMapelSiswa}`
                        : filterKelas === "SEMUA" ||
                            filterMapelSiswa === "SEMUA"
                          ? "Pilih Kelas + Mapel"
                          : `🔓 Kunci ${filterKelas} · ${filterMapelSiswa}`}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <PanelLaporanJoki
            kasus={kasusTampil}
            catatan={deteksi.catatan}
            logTersedia={deteksi.logTersedia}
            judul={[
              filterKelas !== "SEMUA" ? filterKelas : "Semua Kelas",
              filterMapelSiswa !== "SEMUA" ? filterMapelSiswa : "Semua Mapel",
            ].join(" - ")}
          />

          {/* TABEL DATABASE SISWA (RESPONSIF, PADAT & WARNA OTOMATIS PER KELAS) */}
          {loadingSiswa ? (
            <div className="flex flex-col items-center justify-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400 gap-2">
              <span className="text-3xl animate-spin">⏳</span>
              <p className="text-xs font-bold">
                Memuat database siswa asesmen...
              </p>
            </div>
          ) : filteredSiswa.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-white rounded-2xl border border-slate-200 text-slate-400 gap-2">
              <span className="text-3xl">📋</span>
              <p className="text-xs font-bold">
                Tidak ada siswa yang sesuai dengan filter.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm max-h-[65vh] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-[11px] font-black uppercase text-slate-700 border-b border-slate-200 sticky top-0 z-20 shadow-xs">
                    <tr>
                      <th className="px-2.5 py-2 text-center w-12">No</th>
                      <th className="px-2.5 py-2">Nama Siswa</th>
                      <th className="px-2.5 py-2">Kelas</th>
                      <th className="px-2.5 py-2">ID Siswa</th>
                      <th className="px-2.5 py-2 text-center">Nilai Ujian</th>
                      <th className="px-2.5 py-2 text-center">Pelanggaran</th>
                      <th className="px-2.5 py-2">Pesan Aktif</th>
                      <th className="px-2.5 py-2">Pengaduan</th>
                      <th className="px-2.5 py-2 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {paginatedSiswa.map((s, idx) => {
                      const nomorUrut = (currentPage - 1) * pageSize + idx + 1;
                      const warna = getWarnaKelas(s.kelas);
                      const isMelanggar = s.pelanggaran > 0;
                      const kunciIndividuAktif = (
                        hpLockPolicy.students || []
                      ).some(
                        (id) =>
                          String(id).trim() ===
                          String(s.id_siswa || "").trim(),
                      );
                      const kunciLebihLuasAktif =
                        hpLockPolicy.global || kunciSesiAktif;
                      const rowKey = [
                        s.id_siswa || "tanpa-id",
                        s.kelas || "tanpa-kelas",
                        s.nama || "tanpa-nama",
                        idx,
                      ].join("-");

                      return (
                        <tr
                          key={rowKey}
                          className={`transition-colors border-l-4 ${warna.border} ${warna.bg} ${
                            isMelanggar
                              ? "!bg-rose-100/90 ring-1 ring-rose-400"
                              : ""
                          }`}
                        >
                          <td className="px-2.5 py-1.5 text-center font-bold text-slate-500">
                            {nomorUrut}
                          </td>
                          <td className="px-2.5 py-1.5 font-bold text-slate-900 leading-tight">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>
                                {s.nama || (
                                  <span className="text-rose-500 italic font-normal">
                                    (Dihapus/Kosong)
                                  </span>
                                )}
                              </span>
                              {s.status_sesi === "AKTIF" && s.device_id && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-teal-100 text-teal-800 border border-teal-300"
                                  title={`Terkunci di HP (Mapel: ${s.mapel_aktif || "-"})`}
                                >
                                  📱 Terkunci HP
                                </span>
                              )}
                              {s.status_sesi === "RESET" && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-300"
                                  title="Sesi perangkat telah direset oleh admin/guru, siswa dapat login dari HP baru"
                                >
                                  🔄 Boleh HP Baru
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5 font-black whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black border ${warna.badge}`}
                            >
                              {s.kelas || "-"}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
                            {s.id_siswa || "-"}
                          </td>
                          <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                            {(() => {
                              const evalRes = evaluasiNilaiSiswa(
                                s,
                                responList,
                                filterMapelSiswa !== "SEMUA"
                                  ? filterMapelSiswa
                                  : "",
                                filteredSiswa,
                                deteksi.responTidakSah,
                              );
                              const jk = deteksi.perSiswa.get(
                                kunciSiswaAsesmen(s),
                              );
                              if (jk && jk.pelaku.length > 0) {
                                return <BadgeJoki info={jk} />;
                              }
                              // Filter mapel "SEMUA" & siswa punya respon di beberapa mapel: jangan tampilkan
                              // satu nilai saja (menyesatkan), tampilkan jumlah mapel + rincian di tooltip.
                              if (
                                evalRes.sudahUjian &&
                                evalRes.banyakMapel &&
                                filterMapelSiswa === "SEMUA"
                              ) {
                                return (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-sky-100 text-sky-800 border border-sky-300 font-mono shadow-2xs cursor-help"
                                    title={evalRes.perMapel
                                      .map(
                                        (m) => `${m.mapel || "-"}: ${m.nilai}`,
                                      )
                                      .join("\n")}
                                  >
                                    {evalRes.perMapel.length} mapel
                                  </span>
                                );
                              }
                              if (evalRes.sudahUjian) {
                                return (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300 font-mono shadow-2xs"
                                    title={`Respon Pertama: ${evalRes.timestamp || "-"}`}
                                  >
                                    {evalRes.nilai}
                                  </span>
                                );
                              }
                              return (
                                <span className="text-slate-400 font-mono text-[11px] italic">
                                  -
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                            {isMelanggar ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black text-white shadow-2xs">
                                ⚠️ {s.pelanggaran}x
                              </span>
                            ) : (
                              <span className="inline-block rounded-full bg-emerald-100/80 px-2 py-0.5 text-[9px] font-bold text-emerald-800 border border-emerald-200">
                                ✓ 0
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {s.pesan ? (
                              <span
                                className="inline-block max-w-[140px] truncate rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-300"
                                title={s.pesan}
                              >
                                💬 {s.pesan}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">
                                -
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {s.pengaduan ? (
                              <span
                                className="inline-block max-w-[140px] truncate rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 border border-blue-200"
                                title={s.pengaduan}
                              >
                                📢 {s.pengaduan}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">
                                -
                              </span>
                            )}
                          </td>
                          <td className="min-w-[150px] px-2 py-1.5 text-center">
                            <div className="mx-auto flex max-w-[190px] flex-wrap items-center justify-center gap-1 sm:max-w-none">
                              {/* Reset Perangkat HP */}
                              <button
                                onClick={() => handleResetDeviceSiswa(s)}
                                disabled={actionLoading}
                                className="rounded bg-teal-600 hover:bg-teal-700 text-white px-1.5 py-0.5 sm:px-2 sm:py-0.5 text-[10px] font-bold transition-all shadow-2xs flex items-center gap-0.5 cursor-pointer disabled:opacity-40"
                                title="Reset kunci perangkat siswa ini agar bisa login di HP baru"
                              >
                                <span>📱</span>
                                <span className="hidden sm:inline">
                                  Reset HP
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleAturKunciHp(
                                    "student",
                                    !kunciIndividuAktif,
                                    s,
                                  )
                                }
                                disabled={
                                  actionLoading ||
                                  !s.id_siswa ||
                                  s.id_siswa === "-" ||
                                  (kunciLebihLuasAktif && !kunciIndividuAktif)
                                }
                                className={`rounded px-1.5 py-0.5 sm:px-2 text-[10px] font-bold transition-all shadow-2xs flex items-center gap-0.5 cursor-pointer disabled:opacity-40 ${
                                  kunciIndividuAktif
                                    ? "bg-indigo-700 hover:bg-indigo-800 text-white"
                                    : "bg-indigo-100 hover:bg-indigo-200 text-indigo-900"
                                }`}
                                title={
                                  kunciLebihLuasAktif && !kunciIndividuAktif
                                    ? "Kunci sudah aktif melalui kebijakan global/mapel"
                                    : kunciIndividuAktif
                                      ? "Nonaktifkan kunci khusus siswa ini"
                                      : "Aktifkan kunci HP khusus untuk siswa ini"
                                }
                              >
                                <span>🔐</span>
                                <span className="hidden sm:inline">
                                  {kunciIndividuAktif ? "Kunci ON" : "Kunci"}
                                </span>
                              </button>

                              <button
                                onClick={() => handleResetPelanggaranSiswa(s)}
                                disabled={actionLoading || s.pelanggaran === 0}
                                className="rounded bg-amber-500 hover:bg-amber-600 text-white px-1.5 py-0.5 sm:px-2 sm:py-0.5 text-[10px] font-bold transition-all disabled:opacity-30 shadow-2xs flex items-center gap-0.5 cursor-pointer"
                                title="Reset pelanggaran siswa ke 0"
                              >
                                <span>0️⃣</span>
                                <span className="hidden sm:inline">0</span>
                              </button>
                              <button
                                onClick={() => {
                                  setTargetPesan({
                                    tipe: "siswa",
                                    kelas: s.kelas,
                                    nama: s.nama,
                                  });
                                  setShowPesanModal(true);
                                }}
                                className="rounded bg-blue-600 hover:bg-blue-700 text-white px-1.5 py-0.5 sm:px-2 sm:py-0.5 text-[10px] font-bold transition-all shadow-2xs flex items-center gap-0.5 cursor-pointer"
                                title="Kirim pesan ke siswa ini"
                              >
                                <span>💬</span>
                                <span className="hidden sm:inline">Pesan</span>
                              </button>
                              {isAdminAsesmen && (
                                <button
                                  onClick={() => handleHapusAkunSiswa(s)}
                                  disabled={actionLoading}
                                  className="rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold transition-all flex items-center gap-0.5 cursor-pointer"
                                  title="Hapus total baris siswa dari spreadsheet database"
                                >
                                  <span>🗑️</span>
                                  <span className="hidden sm:inline">
                                    Hapus
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* PAGINATION CONTROLLER */}
              {pageSize < 9999 && totalPages > 1 && (
                <div className="flex items-center justify-between bg-white px-4 py-2.5 rounded-2xl border border-slate-200 text-xs">
                  <span className="text-slate-500 font-medium">
                    Halaman <b>{currentPage}</b> dari <b>{totalPages}</b> (Total{" "}
                    {filteredSiswa.length} Siswa)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-2.5 py-1 rounded-lg border text-xs font-bold disabled:opacity-40 hover:bg-slate-50"
                    >
                      ◀ Sebelumnya
                    </button>
                    <span className="px-2 font-bold text-slate-700">
                      {currentPage}
                    </span>
                    <button
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages, p + 1))
                      }
                      disabled={currentPage === totalPages}
                      className="px-2.5 py-1 rounded-lg border text-xs font-bold disabled:opacity-40 hover:bg-slate-50"
                    >
                      Berikutnya ▶
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: TAMBAH SESI UJIAN BARU                          */}
      {/* ======================================================== */}
      {modalTambahOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <span>➕</span>
                  <span>Tambah Sesi Ujian Baru</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pembuat: <b>{user?.nama || "Guru"}</b> •{" "}
                  {isAdminAsesmen
                    ? "Mode Admin (Bisa pilih kelas apa saja)"
                    : "Hanya kelas & mapel yang Anda ajar"}
                </p>
              </div>
              <button
                onClick={() => setModalTambahOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitTambah} className="space-y-3.5">
              {/* DROPDOWN PILIHAN MAPEL GURU */}
              {!isAdminAsesmen ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Pilih Kelas & Mapel Anda{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  {opsiMapelGuru.length > 0 ? (
                    <select
                      value={selectedMapelOption}
                      onChange={(e) => {
                        setSelectedMapelOption(e.target.value);
                        if (e.target.value) {
                          const [k, ...rest] = e.target.value.split("||");
                          const m = rest.join("||");
                          setFormTambah((prev) => ({
                            ...prev,
                            kelas: (k || "").trim().toUpperCase(),
                            mapel: (m || "").trim().toUpperCase(),
                          }));
                        } else {
                          setFormTambah((prev) => ({
                            ...prev,
                            kelas: "",
                            mapel: "",
                          }));
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 bg-white"
                      required
                    >
                      <option value="">
                        -- Pilih dari Mapel yang Anda Ajar --
                      </option>
                      {opsiMapelGuru.map((op, i) => (
                        <option key={i} value={`${op.kelas}||${op.namaMapel}`}>
                          📌 Kelas {op.kelas} — {op.namaMapel}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded-lg border border-rose-200">
                      ⚠️ Anda belum memiliki daftar mapel yang dibuat. Buat
                      mapel terlebih dahulu di portal Guru Mapel.
                    </p>
                  )}
                  <p className="text-[10px] text-slate-400 mt-1">
                    * Terkunci otomatis sesuai kelas & mata pelajaran yang Anda
                    ajar.
                  </p>
                </div>
              ) : null}

              {/* TAMPILAN KELAS & MAPEL */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Kelas <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formTambah.kelas}
                    readOnly={!isAdminAsesmen}
                    onChange={(e) =>
                      setFormTambah({
                        ...formTambah,
                        kelas: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="Pilih dari dropdown di atas"
                    className={`w-full rounded-xl border p-2.5 text-xs font-bold outline-none ${
                      !isAdminAsesmen
                        ? "bg-slate-100 text-slate-700 border-slate-200 cursor-not-allowed"
                        : "bg-white text-slate-800 border-slate-300 focus:border-blue-500"
                    }`}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Mata Pelajaran <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formTambah.mapel}
                    readOnly={!isAdminAsesmen}
                    onChange={(e) =>
                      setFormTambah({
                        ...formTambah,
                        mapel: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="Pilih dari dropdown di atas"
                    className={`w-full rounded-xl border p-2.5 text-xs font-bold outline-none ${
                      !isAdminAsesmen
                        ? "bg-slate-100 text-slate-700 border-slate-200 cursor-not-allowed"
                        : "bg-white text-slate-800 border-slate-300 focus:border-blue-500"
                    }`}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Token Masuk Ujian
                  </label>
                  <input
                    type="text"
                    value={formTambah.token}
                    onChange={(e) =>
                      setFormTambah({ ...formTambah, token: e.target.value })
                    }
                    placeholder="Contoh: 1234"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold font-mono text-emerald-700 outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Kode Kirim Jawaban
                  </label>
                  <input
                    type="text"
                    value={formTambah.kodeKirim}
                    onChange={(e) =>
                      setFormTambah({
                        ...formTambah,
                        kodeKirim: e.target.value,
                      })
                    }
                    placeholder="Contoh: 8888"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold font-mono text-amber-800 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Link Google Form Ujian
                </label>
                <input
                  type="url"
                  value={formTambah.link}
                  onChange={(e) =>
                    setFormTambah({ ...formTambah, link: e.target.value })
                  }
                  placeholder="https://docs.google.com/forms/d/e/.../viewform"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              {/* KOTAK EMAIL BOT SERVICE ACCOUNT */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-blue-900 uppercase block">
                      🤖 Email Bot Asesmen (Bagikan Akses Spreadsheet)
                    </span>
                    <span className="text-[11px] sm:text-xs font-mono font-bold text-blue-950 select-all break-all">
                      {GOOGLE_BOT_EMAIL}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        typeof navigator !== "undefined" &&
                        navigator.clipboard
                      ) {
                        navigator.clipboard.writeText(GOOGLE_BOT_EMAIL);
                        alert("Email bot berhasil disalin ke clipboard!");
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1"
                  >
                    <span>📋</span>
                    <span>Salin Email</span>
                  </button>
                </div>
                <p className="text-[10px] text-blue-700 leading-relaxed">
                  * Buka Google Sheet respon ujian &gt; Klik{" "}
                  <b>Bagikan (Share)</b> &gt; Berikan akses <b>Viewer</b> ke
                  email bot di atas &gt; Salin link spreadsheet-nya lalu tempel
                  di bawah.
                </p>
              </div>

              {/* URL SPREADSHEET RESPON GOOGLE FORM */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  URL Spreadsheet Respon Form
                </label>
                <input
                  type="url"
                  value={formTambah.sheet_respon_url}
                  onChange={(e) =>
                    setFormTambah({
                      ...formTambah,
                      sheet_respon_url: e.target.value,
                    })
                  }
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                />
              </div>

              {/* PILIHAN GURU PENGAMPU UJIAN */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Guru Pengampu Ujian <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formTambah.nama_guru}
                  onChange={(e) => {
                    const val = e.target.value;
                    const foundG = daftarSemuaGuru.find(
                      (g) =>
                        (g.NAMA_GURU || g.nama || "").trim().toLowerCase() ===
                        val.trim().toLowerCase(),
                    );
                    setFormTambah({
                      ...formTambah,
                      nama_guru: val,
                      id_guru: foundG?.ID_GURU || foundG?.id || "",
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 bg-white"
                >
                  <option value={user?.nama || "Guru"}>
                    👤 {user?.nama || "Guru"} (Anda Sendiri)
                  </option>
                  {daftarSemuaGuru
                    .filter((g) => {
                      const n = (g.NAMA_GURU || g.nama || "").trim();
                      return (
                        n &&
                        n.toLowerCase() !==
                          (user?.nama || "").trim().toLowerCase()
                      );
                    })
                    .map((g, idx) => {
                      const nama = g.NAMA_GURU || g.nama;
                      const idG = g.ID_GURU || g.id;
                      return (
                        <option key={idx} value={nama}>
                          {nama} {idG ? `[${idG}]` : ""}
                        </option>
                      );
                    })}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  * Tentukan guru pengampu sesi ujian ini agar tidak selalu
                  otomatis atas nama admin.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t">
                <button
                  type="submit"
                  disabled={
                    actionLoading ||
                    (!isAdminAsesmen &&
                      (!formTambah.kelas || !formTambah.mapel))
                  }
                  className="flex-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-black py-2.5 transition-all shadow-md active:scale-95 disabled:opacity-50"
                >
                  {actionLoading ? "Menyimpan..." : "➕ Simpan ke Sheet UJIAN"}
                </button>
                <button
                  type="button"
                  onClick={() => setModalTambahOpen(false)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-4 transition-all"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: EDIT SESI UJIAN (HANYA UPDATE BARIS LAMA)       */}
      {/* ======================================================== */}
      {modalEditOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-amber-300">
            <div className="flex items-center justify-between pb-3 border-b border-amber-100 mb-4 bg-amber-50/70 -mx-6 -mt-6 p-5 rounded-t-3xl border-b">
              <div>
                <h3 className="text-base font-black text-amber-950 flex items-center gap-2">
                  <span>✏️</span>
                  <span>Edit Ujian: Baris #{formEdit.rowIndex}</span>
                </h3>
                <p className="text-[11px] text-amber-800">
                  Data pada baris <b>#{formEdit.rowIndex}</b> akan diperbarui di
                  spreadsheet (tidak menambah baris baru).
                </p>
              </div>
              <button
                onClick={() => setModalEditOpen(false)}
                className="text-amber-800 hover:text-amber-950 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-3.5 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Kelas <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formEdit.kelas}
                    onChange={(e) =>
                      setFormEdit({
                        ...formEdit,
                        kelas: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="Contoh: X TJKT 1"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Mata Pelajaran <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formEdit.mapel}
                    onChange={(e) =>
                      setFormEdit({
                        ...formEdit,
                        mapel: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="Contoh: K5-PKPJ"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Token Masuk Ujian
                  </label>
                  <input
                    type="text"
                    value={formEdit.token}
                    onChange={(e) =>
                      setFormEdit({ ...formEdit, token: e.target.value })
                    }
                    placeholder="Contoh: 1234"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold font-mono text-emerald-700 outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Kode Kirim Jawaban
                  </label>
                  <input
                    type="text"
                    value={formEdit.kodeKirim}
                    onChange={(e) =>
                      setFormEdit({ ...formEdit, kodeKirim: e.target.value })
                    }
                    placeholder="Contoh: 8888"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold font-mono text-amber-800 outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Link Google Form Ujian
                </label>
                <input
                  type="url"
                  value={formEdit.link}
                  onChange={(e) =>
                    setFormEdit({ ...formEdit, link: e.target.value })
                  }
                  placeholder="https://docs.google.com/forms/d/e/.../viewform"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-medium text-slate-800 outline-none focus:border-amber-500"
                />
              </div>

              {/* KOTAK EMAIL BOT SERVICE ACCOUNT */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-blue-900 uppercase block">
                      🤖 Email Bot Asesmen (Bagikan Akses Spreadsheet)
                    </span>
                    <span className="text-[11px] sm:text-xs font-mono font-bold text-blue-950 select-all break-all">
                      {GOOGLE_BOT_EMAIL}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        typeof navigator !== "undefined" &&
                        navigator.clipboard
                      ) {
                        navigator.clipboard.writeText(GOOGLE_BOT_EMAIL);
                        alert("Email bot berhasil disalin ke clipboard!");
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition shadow-2xs active:scale-95 cursor-pointer flex items-center gap-1"
                  >
                    <span>📋</span>
                    <span>Salin Email</span>
                  </button>
                </div>
                <p className="text-[10px] text-blue-700 leading-relaxed">
                  * Buka Google Sheet respon ujian &gt; Klik{" "}
                  <b>Bagikan (Share)</b> &gt; Berikan akses <b>Viewer</b> ke
                  email bot di atas &gt; Salin link spreadsheet-nya lalu tempel
                  di bawah.
                </p>
              </div>

              {/* URL SPREADSHEET RESPON GOOGLE FORM */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  URL Spreadsheet Respon Form
                </label>
                <input
                  type="url"
                  value={formEdit.sheet_respon_url}
                  onChange={(e) =>
                    setFormEdit({
                      ...formEdit,
                      sheet_respon_url: e.target.value,
                    })
                  }
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-mono text-slate-800 outline-none focus:border-amber-500"
                />
              </div>

              {/* PILIHAN GURU PENGAMPU UJIAN */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Guru Pengampu Ujian
                </label>
                <select
                  value={formEdit.nama_guru}
                  onChange={(e) => {
                    const val = e.target.value;
                    const foundG = daftarSemuaGuru.find(
                      (g) =>
                        (g.NAMA_GURU || g.nama || "").trim().toLowerCase() ===
                        val.trim().toLowerCase(),
                    );
                    setFormEdit({
                      ...formEdit,
                      nama_guru: val,
                      id_guru: foundG?.ID_GURU || foundG?.id || "",
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-amber-500 bg-white"
                >
                  <option value={formEdit.guru || user?.nama || "Guru"}>
                    👤 {formEdit.guru || user?.nama || "Guru"}
                  </option>
                  {daftarSemuaGuru
                    .filter((g) => {
                      const n = (g.NAMA_GURU || g.nama || "").trim();
                      return (
                        n &&
                        n.toLowerCase() !==
                          (formEdit.guru || "").trim().toLowerCase()
                      );
                    })
                    .map((g, idx) => {
                      const nama = g.NAMA_GURU || g.nama;
                      const idG = g.ID_GURU || g.id;
                      return (
                        <option key={idx} value={nama}>
                          {nama} {idG ? `[${idG}]` : ""}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t">
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 rounded-xl bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 hover:from-amber-700 hover:to-orange-800 text-white text-xs font-black py-2.5 transition-all shadow-md active:scale-95 disabled:opacity-50"
                >
                  {actionLoading
                    ? "Menyimpan Perubahan..."
                    : `💾 Simpan Perubahan Baris #${formEdit.rowIndex}`}
                </button>
                <button
                  type="button"
                  onClick={() => setModalEditOpen(false)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-4 transition-all"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: INPUT KODE KHUSUS ADMIN ASESMEN                  */}
      {/* ======================================================== */}
      {showModalPin && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-amber-300 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-2xl border border-amber-200 mb-3">
              🔑
            </div>
            <h4 className="text-base font-black text-slate-900">
              Kode Khusus Admin Asesmen
            </h4>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Masukkan kode khusus pengelola ujian untuk membuka izin penuh
              mengedit & menghapus seluruh sesi ujian.
            </p>

            {pinError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-bold text-rose-700">
                ⚠️ {pinError}
              </div>
            )}

            <form onSubmit={handleVerifyPin} className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                value={inputPin}
                onChange={(e) => setInputPin(e.target.value)}
                placeholder="Masukkan Kode Admin Asesmen"
                className="w-full text-center tracking-widest text-lg font-black rounded-xl border border-slate-300 py-3 text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                autoFocus
                required
              />

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={actionLoading || !inputPin.trim()}
                  className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-amber-950 text-xs font-black py-2.5 transition-all shadow-md active:scale-95 disabled:opacity-50"
                >
                  {actionLoading ? "Memverifikasi..." : "Verifikasi Kode"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModalPin(false)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-3 transition-all"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: KIRIM PESAN UJIAN                               */}
      {/* ======================================================== */}
      {showPesanModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-slate-200">
            <h4 className="text-sm font-black text-slate-900 mb-1">
              💬 Kirim Pesan / Reset Ujian
            </h4>
            <p className="text-xs text-slate-500 mb-3">
              {targetPesan.tipe === "siswa"
                ? `Penerima: ${targetPesan.nama} (${targetPesan.kelas})`
                : targetPesan.kelas === "SEMUA"
                  ? "Penerima: SELURUH SISWA DI SEMUA KELAS"
                  : `Penerima: SEMUA SISWA KELAS ${targetPesan.kelas}`}
            </p>

            <form onSubmit={handleKirimPesanSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Isi Pesan
                </label>
                <textarea
                  value={pesanInput}
                  onChange={(e) => setPesanInput(e.target.value)}
                  placeholder="Ketik pesan arahan..."
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                  required
                />
              </div>

              {/* Template Cepat & Perintah Khusus */}
              <div className="space-y-2">
                <div>
                  <span className="text-[10px] font-black text-amber-800 uppercase flex items-center gap-1">
                    <span>⚡</span> Perintah Otomatis Asesmen:
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPesanInput("BUKA KUNCI")}
                      className="text-[10px] bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 text-emerald-900 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Membuka kunci soal & timer selesai agar siswa bisa submit sekarang"
                    >
                      <span>🔓</span> BUKA KUNCI
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("HAPUS PELANGGARAN")}
                      className="text-[10px] bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Reset pelanggaran siswa jadi 0 & tutup layar hukuman 3 menit"
                    >
                      <span>0️⃣</span> HAPUS PELANGGARAN
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("KUNCI SOAL")}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Kunci kembali formulir soal ujian siswa"
                    >
                      <span>🔒</span> KUNCI SOAL
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("TAMBAH WAKTU 10")}
                      className="text-[10px] bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-900 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Menambah 10 menit sisa waktu ujian siswa"
                    >
                      <span>⏱️</span> +10 MENIT
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("TAMBAH WAKTU 5")}
                      className="text-[10px] bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-900 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Menambah 5 menit sisa waktu ujian siswa"
                    >
                      <span>⏱️</span> +5 MENIT
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("UJIAN DI RESET")}
                      className="text-[10px] bg-rose-100 hover:bg-rose-200 border border-rose-300 text-rose-900 font-black px-2 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Batalkan sesi ujian & keluarkan siswa ke halaman /exam"
                    >
                      <span>⚠️</span> UJIAN DI RESET
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Pesan Arahan Biasa:
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPesanInput("Fokus pada soal ujian Anda!")
                      }
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md text-slate-700 font-semibold cursor-pointer"
                    >
                      Fokus pada soal
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesanInput("Sisa waktu 15 menit lagi.")}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md text-slate-700 font-semibold cursor-pointer"
                    >
                      Sisa waktu 15 menit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPesanInput(
                          "Periksa kembali jawaban Anda sebelum submit.",
                        )
                      }
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md text-slate-700 font-semibold cursor-pointer"
                    >
                      Periksa jawaban
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t">
                <button
                  type="submit"
                  disabled={actionLoading || !pesanInput.trim()}
                  className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black py-2.5 transition-all disabled:opacity-50"
                >
                  {actionLoading ? "Mengirim..." : "Kirim Pesan"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPesanModal(false)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-4 transition-all"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PRINT REKAP NILAI PDF */}
      <ModalPrintRekapUjian
        isOpen={showPrintRekapModal}
        onClose={() => setShowPrintRekapModal(false)}
        kelas={filterKelas !== "SEMUA" ? filterKelas : "Semua Kelas"}
        mapel={filterMapelSiswa !== "SEMUA" ? filterMapelSiswa : "Semua Mapel"}
        daftarSiswa={filteredSiswa}
        semuaSiswa={daftarSiswa}
        responList={responList}
        user={user}
      />
    </div>
  );
}
