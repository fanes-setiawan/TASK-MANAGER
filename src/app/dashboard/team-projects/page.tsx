"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import styles from "./team-projects.module.css";
import { 
  ProjectData, 
  AnnualRenewal, 
  TeamPayout,
  getProjects, 
  saveProject, 
  updateProject, 
  deleteProject,
  saveTeamPayout,
  getTeamPayouts,
  deleteTeamPayout
} from "@/lib/firebase/firestore";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";

export default function TeamProjectsPage() {
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [payouts, setPayouts] = useState<TeamPayout[]>([]);
  const [userId, setUserId] = useState<string>("");

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [appStatusFilter, setAppStatusFilter] = useState("All");
  const [withdrawnFilter, setWithdrawnFilter] = useState("All");
  const [viewTab, setViewTab] = useState<"table" | "payouts">("table");

  // Selection for Payout
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectData | null>(null);
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [activeRenewalProject, setActiveRenewalProject] = useState<ProjectData | null>(null);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [activeInvoiceUrl, setActiveInvoiceUrl] = useState<string | null>(null);

  // Form State for Add / Edit App
  const [appForm, setAppForm] = useState({
    projectName: "",
    clientName: "",
    phone: "",
    uploadDate: "",
    releaseDate: "",
    totalCost: 1000000,
    downPayment: 300000,
    paymentStatus: "Lunas" as "Lunas" | "DP" | "Belum Bayar" | "Batal",
    appStatus: "active" as "active" | "inactive",
    mySharePercentage: 60,
    partnerSharePercentage: 40,
    invoiceUrl: "",
    notes: ""
  });

  // Form State for Adding Renewal
  const [renewalForm, setRenewalForm] = useState({
    year: new Date().getFullYear(),
    amount: 500000,
    isPaid: false,
    paidDate: "",
    notes: ""
  });

  // Form State for Payout
  const [payoutForm, setPayoutForm] = useState({
    payoutDate: new Date().toISOString().split("T")[0],
    notes: ""
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load projects & payouts
  const loadData = async (uid: string) => {
    try {
      setLoading(true);
      const allProjects = await getProjects(uid);
      // Filter only team projects
      const teamProjects = allProjects.filter(p => p.projectType === "team");
      setProjects(teamProjects);

      const userPayouts = await getTeamPayouts(uid);
      setPayouts(userPayouts);
    } catch (err) {
      console.error("Failed to load team projects", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserId(user.uid);
        loadData(user.uid);
      } else {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Summary Metrics Calculations
  const metrics = useMemo(() => {
    let totalApps = projects.length;
    let activeApps = 0;
    let totalRevenue = 0;
    let totalCollected = 0;
    let readyToWithdrawAmount = 0;
    let withdrawnAmount = 0;

    projects.forEach(p => {
      if (p.appStatus !== "inactive") activeApps++;

      const cost = Number(p.totalCost) || 0;
      const dp = Number(p.downPayment) || 0;
      totalRevenue += cost;

      // Calculate collected money based on status
      let collected = 0;
      if (p.paymentStatus === "Lunas") {
        collected = cost;
      } else if (p.paymentStatus === "DP") {
        collected = dp;
      }
      totalCollected += collected;

      if (p.isWithdrawn) {
        withdrawnAmount += collected;
      } else {
        readyToWithdrawAmount += collected;
      }
    });

    const defaultShare = 60; // 60% default
    const myShareTotal = (totalCollected * defaultShare) / 100;
    const partnerShareTotal = (totalCollected * (100 - defaultShare)) / 100;

    return {
      totalApps,
      activeApps,
      inactiveApps: totalApps - activeApps,
      totalRevenue,
      totalCollected,
      readyToWithdrawAmount,
      withdrawnAmount,
      myShareTotal,
      partnerShareTotal,
    };
  }, [projects]);

  // Filtered Projects for Table
  const filteredProjects = useMemo(() => {
    return projects.filter(p => {
      // Search
      const q = searchQuery.toLowerCase().trim();
      const matchSearch = !q || 
        (p.projectName && p.projectName.toLowerCase().includes(q)) ||
        (p.clientName && p.clientName.toLowerCase().includes(q)) ||
        (p.phone && p.phone.toLowerCase().includes(q));

      // Status Payment
      const matchStatus = statusFilter === "All" || p.paymentStatus === statusFilter;

      // Status App (active / inactive)
      const matchAppStatus = appStatusFilter === "All" || (p.appStatus || "active") === appStatusFilter;

      // Withdrawn Filter
      const matchWithdrawn = withdrawnFilter === "All" || 
        (withdrawnFilter === "withdrawn" && p.isWithdrawn) ||
        (withdrawnFilter === "ready" && !p.isWithdrawn);

      return matchSearch && matchStatus && matchAppStatus && matchWithdrawn;
    });
  }, [projects, searchQuery, statusFilter, appStatusFilter, withdrawnFilter]);

  // Open Modal for Add
  const handleOpenAdd = () => {
    setEditingProject(null);
    setAppForm({
      projectName: "",
      clientName: "",
      phone: "",
      uploadDate: new Date().toISOString().split("T")[0],
      releaseDate: "",
      totalCost: 1000000,
      downPayment: 300000,
      paymentStatus: "Lunas",
      appStatus: "active",
      mySharePercentage: 60,
      partnerSharePercentage: 40,
      invoiceUrl: "",
      notes: ""
    });
    setShowAddModal(true);
  };

  // Open Modal for Edit
  const handleOpenEdit = (p: ProjectData) => {
    setEditingProject(p);
    setAppForm({
      projectName: p.projectName || "",
      clientName: p.clientName || "",
      phone: p.phone || "",
      uploadDate: p.uploadDate || "",
      releaseDate: p.releaseDate || "",
      totalCost: Number(p.totalCost) || 0,
      downPayment: Number(p.downPayment) || 0,
      paymentStatus: (p.paymentStatus as any) || "Lunas",
      appStatus: (p.appStatus as any) || "active",
      mySharePercentage: p.mySharePercentage || 60,
      partnerSharePercentage: p.partnerSharePercentage || 40,
      invoiceUrl: p.invoiceUrl || "",
      notes: (p as any).notes || ""
    });
    setShowAddModal(true);
  };

  // Save Project (Add or Update)
  const handleSaveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appForm.projectName.trim()) {
      alert("Nama aplikasi wajib diisi!");
      return;
    }

    try {
      const remainingPayment = Math.max(0, appForm.totalCost - appForm.downPayment);
      const payload: Partial<ProjectData> = {
        projectName: appForm.projectName.trim(),
        clientName: appForm.clientName.trim(),
        company: appForm.clientName.trim(),
        email: "",
        phone: appForm.phone.trim(),
        currency: "IDR (Rp)",
        ratePerPoint: 3000,
        configJson: "{}",
        projectType: "team",
        uploadDate: appForm.uploadDate,
        releaseDate: appForm.releaseDate,
        totalCost: Number(appForm.totalCost) || 0,
        downPayment: Number(appForm.downPayment) || 0,
        remainingPayment,
        paymentStatus: appForm.paymentStatus,
        appStatus: appForm.appStatus,
        mySharePercentage: appForm.mySharePercentage,
        partnerSharePercentage: appForm.partnerSharePercentage,
        invoiceUrl: appForm.invoiceUrl,
      };

      if (editingProject && editingProject.id) {
        await updateProject(editingProject.id, payload);
      } else {
        await saveProject({
          ...payload,
          annualRenewals: [],
          isWithdrawn: false
        } as ProjectData, userId);
      }

      setShowAddModal(false);
      await loadData(userId);
    } catch (err: any) {
      alert("Gagal menyimpan aplikasi: " + err.message);
    }
  };

  // Quick Toggle Status Pembayaran (Inline Dropdown)
  const handleUpdatePaymentStatus = async (projectId: string, newStatus: any) => {
    try {
      await updateProject(projectId, { paymentStatus: newStatus });
      setProjects(prev => prev.map(p => p.id === projectId ? { ...p, paymentStatus: newStatus } : p));
    } catch (e) {
      console.error("Failed to update payment status", e);
    }
  };

  // Quick Toggle Status App (Aktif / Non-Aktif)
  const handleToggleAppStatus = async (p: ProjectData) => {
    if (!p.id) return;
    const newStatus = p.appStatus === "inactive" ? "active" : "inactive";
    try {
      await updateProject(p.id, { appStatus: newStatus });
      setProjects(prev => prev.map(item => item.id === p.id ? { ...item, appStatus: newStatus } : item));
    } catch (e) {
      console.error("Failed to toggle app status", e);
    }
  };

  // Delete Project
  const handleDeleteApp = async (p: ProjectData) => {
    if (!p.id) return;
    if (!confirm(`Hapus aplikasi "${p.projectName}" dari daftar tim?`)) return;
    try {
      await deleteProject(p.id);
      setProjects(prev => prev.filter(item => item.id !== p.id));
      setSelectedProjectIds(prev => prev.filter(id => id !== p.id));
    } catch (e) {
      alert("Gagal menghapus aplikasi");
    }
  };

  // Invoice File Upload
  const handleUploadInvoiceFile = async (e: React.ChangeEvent<HTMLInputElement>, projectId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      const base64 = ev.target?.result as string;
      if (!base64) return;
      try {
        const res = await fetch("/api/upload-invoice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file: base64 })
        });
        const data = await res.json();
        if (data.url) {
          if (projectId) {
            await updateProject(projectId, { invoiceUrl: data.url });
            setProjects(prev => prev.map(p => p.id === projectId ? { ...p, invoiceUrl: data.url } : p));
            alert("Invoice berhasil diunggah!");
          } else {
            setAppForm(prev => ({ ...prev, invoiceUrl: data.url }));
          }
        }
      } catch (err) {
        alert("Gagal mengunggah invoice");
      }
    };
    reader.readAsDataURL(file);
  };

  // Manage Annual Renewals
  const handleOpenRenewals = (p: ProjectData) => {
    setActiveRenewalProject(p);
    setRenewalForm({
      year: new Date().getFullYear() + 1,
      amount: 500000,
      isPaid: false,
      paidDate: "",
      notes: ""
    });
    setShowRenewalModal(true);
  };

  const handleAddRenewal = async () => {
    if (!activeRenewalProject || !activeRenewalProject.id) return;
    const existing = activeRenewalProject.annualRenewals || [];
    const newEntry: AnnualRenewal = {
      year: Number(renewalForm.year),
      amount: Number(renewalForm.amount) || 0,
      isPaid: renewalForm.isPaid,
      paidDate: renewalForm.paidDate,
      notes: renewalForm.notes
    };
    const updated = [...existing, newEntry].sort((a, b) => a.year - b.year);
    try {
      await updateProject(activeRenewalProject.id, { annualRenewals: updated });
      setActiveRenewalProject({ ...activeRenewalProject, annualRenewals: updated });
      setProjects(prev => prev.map(p => p.id === activeRenewalProject.id ? { ...p, annualRenewals: updated } : p));
    } catch (e) {
      alert("Gagal menambahkan tagihan perpanjangan.");
    }
  };

  const handleToggleRenewalPaid = async (index: number) => {
    if (!activeRenewalProject || !activeRenewalProject.id) return;
    const renewals = [...(activeRenewalProject.annualRenewals || [])];
    if (!renewals[index]) return;
    renewals[index].isPaid = !renewals[index].isPaid;
    if (renewals[index].isPaid && !renewals[index].paidDate) {
      renewals[index].paidDate = new Date().toISOString().split("T")[0];
    }
    try {
      await updateProject(activeRenewalProject.id, { annualRenewals: renewals });
      setActiveRenewalProject({ ...activeRenewalProject, annualRenewals: renewals });
      setProjects(prev => prev.map(p => p.id === activeRenewalProject.id ? { ...p, annualRenewals: renewals } : p));
    } catch (e) {
      alert("Gagal memperbarui status perpanjangan.");
    }
  };

  const handleDeleteRenewal = async (index: number) => {
    if (!activeRenewalProject || !activeRenewalProject.id) return;
    const renewals = (activeRenewalProject.annualRenewals || []).filter((_, i) => i !== index);
    try {
      await updateProject(activeRenewalProject.id, { annualRenewals: renewals });
      setActiveRenewalProject({ ...activeRenewalProject, annualRenewals: renewals });
      setProjects(prev => prev.map(p => p.id === activeRenewalProject.id ? { ...p, annualRenewals: renewals } : p));
    } catch (e) {
      alert("Gagal menghapus tahun perpanjangan.");
    }
  };

  // Payout Management
  const selectedProjectsData = useMemo(() => {
    return projects.filter(p => p.id && selectedProjectIds.includes(p.id));
  }, [projects, selectedProjectIds]);

  const payoutSummary = useMemo(() => {
    let total = 0;
    selectedProjectsData.forEach(p => {
      const cost = Number(p.totalCost) || 0;
      const dp = Number(p.downPayment) || 0;
      if (p.paymentStatus === "Lunas") total += cost;
      else if (p.paymentStatus === "DP") total += dp;
    });
    const myShare = (total * 60) / 100;
    const partnerShare = (total * 40) / 100;
    return { total, myShare, partnerShare };
  }, [selectedProjectsData]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const readyIds = filteredProjects
        .filter(p => !p.isWithdrawn && (p.paymentStatus === "Lunas" || p.paymentStatus === "DP"))
        .map(p => p.id!)
        .filter(Boolean);
      setSelectedProjectIds(readyIds);
    } else {
      setSelectedProjectIds([]);
    }
  };

  const handleToggleSelectProject = (id: string) => {
    setSelectedProjectIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleConfirmPayout = async () => {
    if (selectedProjectIds.length === 0) {
      alert("Pilih minimal 1 aplikasi untuk dicairkan!");
      return;
    }

    try {
      await saveTeamPayout({
        createdBy: userId,
        payoutDate: payoutForm.payoutDate,
        projectIds: selectedProjectIds,
        projectNames: selectedProjectsData.map(p => p.projectName),
        totalCollected: payoutSummary.total,
        mySharePercent: 60,
        partnerSharePercent: 40,
        myShareAmount: payoutSummary.myShare,
        partnerShareAmount: payoutSummary.partnerShare,
        notes: payoutForm.notes
      }, userId);

      alert(`Pencairan berhasil dicatat! Hak Anda (60%): Rp ${payoutSummary.myShare.toLocaleString("id-ID")}`);
      setSelectedProjectIds([]);
      setShowPayoutModal(false);
      await loadData(userId);
    } catch (e: any) {
      alert("Gagal memproses pencairan: " + e.message);
    }
  };

  const handleDeletePayoutRecord = async (payout: TeamPayout) => {
    if (!payout.id) return;
    if (!confirm(`Batalkan pencairan tanggal ${payout.payoutDate}? Status aplikasi terkait akan dikembalikan ke Belum Dicairkan.`)) return;
    try {
      await deleteTeamPayout(payout.id, payout.projectIds || []);
      await loadData(userId);
    } catch (e) {
      alert("Gagal membatalkan pencairan");
    }
  };

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.headerRow}>
        <div className={styles.headerLeft}>
          <h2>
            <span className="material-symbols-outlined" style={{ color: "#2563eb", fontSize: "30px" }}>
              diversity_3
            </span>
            Project Tim & Investasi (Release Tracker)
          </h2>
          <p>Kelola daftar rilis aplikasi tim, monitoring bagi hasil pendapatan 60%:40%, invoice, dan perpanjangan tahunan.</p>
        </div>
        <div className={styles.headerActions}>
          <button 
            className={viewTab === "table" ? styles.btnPrimary : styles.btnSecondary} 
            onClick={() => setViewTab("table")}
          >
            <span className="material-symbols-outlined">table_chart</span>
            Tabel Aplikasi
          </button>
          <button 
            className={viewTab === "payouts" ? styles.btnPrimary : styles.btnSecondary} 
            onClick={() => setViewTab("payouts")}
          >
            <span className="material-symbols-outlined">history_edu</span>
            Riwayat Pencairan ({payouts.length})
          </button>
          <button className={styles.btnEmerald} onClick={handleOpenAdd}>
            <span className="material-symbols-outlined">add_circle</span>
            Tambah Aplikasi
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <div className={styles.summaryCardTop}>
            <span className={styles.summaryLabel}>Total Aplikasi</span>
            <span className={`material-symbols-outlined ${styles.summaryIcon}`}>apps</span>
          </div>
          <div className={styles.summaryValue}>{metrics.totalApps} Aplikasi</div>
          <div className={styles.summarySubtext}>
            <span style={{ color: "#16a34a", fontWeight: 600 }}>● {metrics.activeApps} Aktif</span>
            <span>•</span>
            <span style={{ color: "#94a3b8" }}>{metrics.inactiveApps} Non-Aktif</span>
          </div>
        </div>

        <div className={styles.summaryCard}>
          <div className={styles.summaryCardTop}>
            <span className={styles.summaryLabel}>Total Pendapatan Terkumpul</span>
            <span className={`material-symbols-outlined ${styles.summaryIcon}`} style={{ color: "#059669", background: "#ecfdf5" }}>
              account_balance_wallet
            </span>
          </div>
          <div className={styles.summaryValue}>Rp {metrics.totalCollected.toLocaleString("id-ID")}</div>
          <div className={styles.summarySubtext}>
            Dari total tagihan Rp {metrics.totalRevenue.toLocaleString("id-ID")}
          </div>
        </div>

        <div className={styles.summaryCard}>
          <div className={styles.summaryCardTop}>
            <span className={styles.summaryLabel}>Bagi Hasil (60% : 40%)</span>
            <span className={`material-symbols-outlined ${styles.summaryIcon}`} style={{ color: "#d97706", background: "#fffbeb" }}>
              pie_chart
            </span>
          </div>
          <div className={styles.shareSplitRow}>
            <span style={{ color: "#0f172a", fontWeight: 600 }}>Hak Saya (60%):</span>
            <span style={{ color: "#2563eb", fontWeight: 700 }}>Rp {metrics.myShareTotal.toLocaleString("id-ID")}</span>
          </div>
          <div className={styles.shareSplitRow} style={{ borderTop: "none", paddingTop: "0" }}>
            <span style={{ color: "#64748b" }}>Hak Tim/Partner (40%):</span>
            <span style={{ color: "#64748b", fontWeight: 600 }}>Rp {metrics.partnerShareTotal.toLocaleString("id-ID")}</span>
          </div>
        </div>

        <div className={styles.summaryCard}>
          <div className={styles.summaryCardTop}>
            <span className={styles.summaryLabel}>Status Pencairan</span>
            <span className={`material-symbols-outlined ${styles.summaryIcon}`} style={{ color: "#7c3aed", background: "#f5f3ff" }}>
              payments
            </span>
          </div>
          <div className={styles.summaryValue} style={{ color: metrics.readyToWithdrawAmount > 0 ? "#d97706" : "#16a34a" }}>
            Rp {metrics.readyToWithdrawAmount.toLocaleString("id-ID")}
          </div>
          <div className={styles.summarySubtext}>
            <span>Siap Dicairkan (Belum Dibagi)</span>
          </div>
        </div>
      </div>

      {viewTab === "table" ? (
        <>
          {/* Filters & Actions Bar */}
          <div className={styles.filterBar}>
            <div className={styles.filterLeft}>
              <div className={styles.searchBox}>
                <span className={`material-symbols-outlined ${styles.searchIcon}`}>search</span>
                <input 
                  type="text" 
                  placeholder="Cari aplikasi / client / no hp..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className={styles.searchInput}
                />
              </div>

              <select 
                value={statusFilter} 
                onChange={e => setStatusFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="All">Semua Pembayaran</option>
                <option value="Lunas">Lunas</option>
                <option value="DP">Down Payment (DP)</option>
                <option value="Belum Bayar">Belum Bayar</option>
                <option value="Batal">Batal</option>
              </select>

              <select 
                value={appStatusFilter} 
                onChange={e => setAppStatusFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="All">Semua Status Rilis</option>
                <option value="active">Aktif</option>
                <option value="inactive">Non-Aktif</option>
              </select>

              <select 
                value={withdrawnFilter} 
                onChange={e => setWithdrawnFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="All">Semua Pencairan</option>
                <option value="ready">Siap Dicairkan</option>
                <option value="withdrawn">Sudah Dicairkan</option>
              </select>
            </div>

            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              {selectedProjectIds.length > 0 && (
                <div className={styles.selectedBadge}>
                  <span>{selectedProjectIds.length} Aplikasi Terpilih</span>
                  <button 
                    className={styles.btnEmerald} 
                    style={{ padding: "6px 12px", fontSize: "12px" }}
                    onClick={() => setShowPayoutModal(true)}
                  >
                    Cairkan Dana (60%:40%)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Spreadsheet Table View */}
          <div className={styles.tableContainer}>
            <table className={styles.sheetTable}>
              <thead>
                {/* Level 1 Group Header */}
                <tr className={styles.superHeaderRow}>
                  <th style={{ width: "40px" }}>
                    <input 
                      type="checkbox" 
                      onChange={e => handleSelectAll(e.target.checked)}
                      checked={selectedProjectIds.length > 0 && selectedProjectIds.length === filteredProjects.filter(p => !p.isWithdrawn).length}
                    />
                  </th>
                  <th style={{ width: "220px" }} className={styles.leftAlign}>NAMA APLIKASI</th>
                  <th colSpan={2}>CLIENT</th>
                  <th colSpan={2}>TANGGAL</th>
                  <th colSpan={3}>TAGIHAN</th>
                  <th style={{ width: "130px" }}>KETERANGAN</th>
                  <th style={{ width: "90px" }}>INVOICE</th>
                  <th style={{ width: "110px" }}>TAHUNAN</th>
                  <th style={{ width: "100px" }}>PENCAIRAN</th>
                  <th style={{ width: "90px" }}>AKSI</th>
                </tr>
                {/* Level 2 Sub Header */}
                <tr className={styles.subHeaderRow}>
                  <th></th>
                  <th className={styles.leftAlign}>Aplikasi & Status</th>
                  <th>Nama</th>
                  <th>Nomor</th>
                  <th>Upload</th>
                  <th>Release</th>
                  <th>Total Biaya</th>
                  <th>Down Payment (DP)</th>
                  <th>Kekurangan</th>
                  <th>Status Bayar</th>
                  <th>File</th>
                  <th>Perpanjangan</th>
                  <th>Bagi Hasil</th>
                  <th>Kelola</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={14} style={{ textAlign: "center", padding: "40px" }}>
                      Memuat data project tim...
                    </td>
                  </tr>
                ) : filteredProjects.length === 0 ? (
                  <tr>
                    <td colSpan={14} className={styles.emptyState}>
                      <span className={`material-symbols-outlined ${styles.emptyStateIcon}`}>apps</span>
                      <p style={{ margin: 0, fontWeight: 500 }}>Belum ada aplikasi yang sesuai.</p>
                      <button className={styles.btnPrimary} onClick={handleOpenAdd} style={{ marginTop: "12px" }}>
                        + Tambah Aplikasi Pertama
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredProjects.map((p) => {
                    const cost = Number(p.totalCost) || 0;
                    const dp = Number(p.downPayment) || 0;
                    const remaining = Math.max(0, cost - dp);
                    const isSelected = p.id ? selectedProjectIds.includes(p.id) : false;
                    const renewalsCount = (p.annualRenewals || []).length;

                    return (
                      <tr key={p.id} style={{ backgroundColor: isSelected ? "#eff6ff" : undefined }}>
                        {/* Checkbox */}
                        <td style={{ textAlign: "center" }}>
                          <input 
                            type="checkbox" 
                            disabled={p.isWithdrawn}
                            checked={isSelected}
                            onChange={() => p.id && handleToggleSelectProject(p.id)}
                          />
                        </td>

                        {/* Nama Aplikasi */}
                        <td className={styles.leftAlign}>
                          <div className={styles.appNameCol}>
                            <span className={styles.appNameText}>{p.projectName}</span>
                            <div 
                              className={p.appStatus === "inactive" ? styles.statusInactivePill : styles.statusActivePill}
                              onClick={() => handleToggleAppStatus(p)}
                              title="Klik untuk ubah status Aktif / Non-Aktif"
                            >
                              <span style={{ fontSize: "10px" }}>●</span>
                              {p.appStatus === "inactive" ? "Non-Aktif" : "Aktif"}
                            </div>
                          </div>
                        </td>

                        {/* Client Nama */}
                        <td className={styles.leftAlign}>
                          <span className={styles.clientName}>{p.clientName || "-"}</span>
                        </td>

                        {/* Client Nomor */}
                        <td>
                          {p.phone ? (
                            <a 
                              href={`https://wa.me/${p.phone.replace(/\D/g, "")}`} 
                              target="_blank" 
                              rel="noreferrer" 
                              className={styles.clientPhone}
                              title="Hubungi via WhatsApp"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: "14px" }}>chat</span>
                              {p.phone}
                            </a>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>-</span>
                          )}
                        </td>

                        {/* Tanggal Upload */}
                        <td style={{ textAlign: "center", fontSize: "12px" }}>
                          {p.uploadDate || "-"}
                        </td>

                        {/* Tanggal Release */}
                        <td style={{ textAlign: "center", fontSize: "12px" }}>
                          {p.releaseDate || "-"}
                        </td>

                        {/* Total Biaya */}
                        <td style={{ fontWeight: 600, textAlign: "right" }}>
                          Rp {cost.toLocaleString("id-ID")}
                        </td>

                        {/* DP */}
                        <td style={{ textAlign: "right", color: dp > 0 ? "#059669" : "#64748b" }}>
                          Rp {dp.toLocaleString("id-ID")}
                        </td>

                        {/* Kekurangan */}
                        <td style={{ textAlign: "right", color: remaining > 0 ? "#dc2626" : "#64748b" }}>
                          Rp {remaining.toLocaleString("id-ID")}
                        </td>

                        {/* Keterangan Status (Spreadsheet Style Dropdown) */}
                        <td style={{ textAlign: "center" }}>
                          <select 
                            value={p.paymentStatus || "Belum Bayar"}
                            onChange={(e) => p.id && handleUpdatePaymentStatus(p.id, e.target.value)}
                            className={
                              p.paymentStatus === "Lunas" ? styles.badgeLunas :
                              p.paymentStatus === "DP" ? styles.badgeDP :
                              p.paymentStatus === "Batal" ? styles.badgeBatal :
                              styles.badgeBelumBayar
                            }
                          >
                            <option value="Lunas">LUNAS ▼</option>
                            <option value="DP">DP ▼</option>
                            <option value="Belum Bayar">BELUM BAYAR ▼</option>
                            <option value="Batal">BATAL ▼</option>
                          </select>
                        </td>

                        {/* Invoice */}
                        <td style={{ textAlign: "center" }}>
                          {p.invoiceUrl ? (
                            <button 
                              className={styles.iconBtn} 
                              onClick={() => setActiveInvoiceUrl(p.invoiceUrl!)}
                              title="Lihat Invoice"
                            >
                              <span className="material-symbols-outlined" style={{ color: "#2563eb", fontSize: "18px" }}>
                                receipt_long
                              </span>
                            </button>
                          ) : (
                            <label className={styles.iconBtn} title="Upload Invoice" style={{ cursor: "pointer" }}>
                              <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>upload_file</span>
                              <input 
                                type="file" 
                                accept="image/*,application/pdf" 
                                style={{ display: "none" }} 
                                onChange={(e) => handleUploadInvoiceFile(e, p.id)} 
                              />
                            </label>
                          )}
                        </td>

                        {/* Tagihan Tahunan */}
                        <td style={{ textAlign: "center" }}>
                          <button 
                            className={styles.iconBtn} 
                            onClick={() => handleOpenRenewals(p)}
                            style={{ gap: "4px", padding: "4px 8px", fontSize: "11px" }}
                            title="Kelola Tagihan Perpanjangan Tahunan"
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: "16px", color: renewalsCount > 0 ? "#d97706" : "#94a3b8" }}>
                              event_repeat
                            </span>
                            <span>({renewalsCount})</span>
                          </button>
                        </td>

                        {/* Status Pencairan */}
                        <td style={{ textAlign: "center" }}>
                          {p.isWithdrawn ? (
                            <span className={styles.withdrawnTag} title={`Dicairkan pada ${p.withdrawnDate || ""}`}>
                              ✓ Dicairkan
                            </span>
                          ) : (
                            <span className={styles.pendingWithdrawTag}>
                              Siap
                            </span>
                          )}
                        </td>

                        {/* Aksi */}
                        <td>
                          <div className={styles.actionBtnGroup}>
                            <button 
                              className={styles.iconBtn} 
                              onClick={() => handleOpenEdit(p)}
                              title="Edit Aplikasi"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>edit</span>
                            </button>
                            <button 
                              className={`${styles.iconBtn} ${styles.iconBtnDelete}`} 
                              onClick={() => handleDeleteApp(p)}
                              title="Hapus"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* Payouts / Riwayat Pencairan Tab */
        <div className={styles.tableContainer} style={{ padding: "20px" }}>
          <h3 style={{ margin: "0 0 16px 0", fontSize: "18px", color: "#0f172a" }}>
            Riwayat Bagi Hasil & Pencairan Dana
          </h3>
          {payouts.length === 0 ? (
            <div className={styles.emptyState}>
              <span className={`material-symbols-outlined ${styles.emptyStateIcon}`}>account_balance</span>
              <p>Belum ada riwayat pencairan dana.</p>
            </div>
          ) : (
            <table className={styles.sheetTable}>
              <thead>
                <tr className={styles.subHeaderRow}>
                  <th style={{ width: "120px" }}>Tanggal</th>
                  <th className={styles.leftAlign}>Aplikasi yang Dicairkan</th>
                  <th>Total Terkumpul</th>
                  <th>Hak Saya (60%)</th>
                  <th>Hak Tim/Partner (40%)</th>
                  <th>Catatan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((pay) => (
                  <tr key={pay.id}>
                    <td style={{ textAlign: "center", fontWeight: 600 }}>{pay.payoutDate}</td>
                    <td className={styles.leftAlign}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                        {(pay.projectNames || []).map((name, i) => (
                          <span key={i} style={{ background: "#f1f5f9", padding: "2px 8px", borderRadius: "4px", fontSize: "12px" }}>
                            {name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>
                      Rp {(pay.totalCollected || 0).toLocaleString("id-ID")}
                    </td>
                    <td style={{ textAlign: "right", color: "#2563eb", fontWeight: 700 }}>
                      Rp {(pay.myShareAmount || 0).toLocaleString("id-ID")}
                    </td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>
                      Rp {(pay.partnerShareAmount || 0).toLocaleString("id-ID")}
                    </td>
                    <td>{pay.notes || "-"}</td>
                    <td style={{ textAlign: "center" }}>
                      <button 
                        className={`${styles.iconBtn} ${styles.iconBtnDelete}`} 
                        onClick={() => handleDeletePayoutRecord(pay)}
                        title="Batalkan Pencairan Ini"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>undo</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Modal: Tambah / Edit Aplikasi */}
      {showAddModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>{editingProject ? "Edit Aplikasi Tim" : "Tambah Aplikasi Rilis Baru"}</h3>
              <button className={styles.closeBtn} onClick={() => setShowAddModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSaveApp}>
              <div className={styles.modalBody}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Nama Aplikasi *</label>
                  <input 
                    type="text" 
                    className={styles.formInput} 
                    placeholder="Contoh: RVM MOBILE, gocha.id"
                    value={appForm.projectName}
                    onChange={e => setAppForm({ ...appForm, projectName: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Nama Client</label>
                    <input 
                      type="text" 
                      className={styles.formInput} 
                      placeholder="Contoh: Haikal Zaky"
                      value={appForm.clientName}
                      onChange={e => setAppForm({ ...appForm, clientName: e.target.value })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Nomor WhatsApp/HP</label>
                    <input 
                      type="text" 
                      className={styles.formInput} 
                      placeholder="085777131017"
                      value={appForm.phone}
                      onChange={e => setAppForm({ ...appForm, phone: e.target.value })}
                    />
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tanggal Upload</label>
                    <input 
                      type="date" 
                      className={styles.formInput} 
                      value={appForm.uploadDate}
                      onChange={e => setAppForm({ ...appForm, uploadDate: e.target.value })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tanggal Release</label>
                    <input 
                      type="date" 
                      className={styles.formInput} 
                      value={appForm.releaseDate}
                      onChange={e => setAppForm({ ...appForm, releaseDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Total Biaya (Rp)</label>
                    <input 
                      type="number" 
                      className={styles.formInput} 
                      value={appForm.totalCost}
                      onChange={e => setAppForm({ ...appForm, totalCost: Number(e.target.value) })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Down Payment / DP (Rp)</label>
                    <input 
                      type="number" 
                      className={styles.formInput} 
                      value={appForm.downPayment}
                      onChange={e => setAppForm({ ...appForm, downPayment: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Status Pembayaran</label>
                    <select 
                      className={styles.formInput}
                      value={appForm.paymentStatus}
                      onChange={e => setAppForm({ ...appForm, paymentStatus: e.target.value as any })}
                    >
                      <option value="Lunas">LUNAS</option>
                      <option value="DP">DP</option>
                      <option value="Belum Bayar">BELUM BAYAR</option>
                      <option value="Batal">BATAL</option>
                    </select>
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Status Aplikasi</label>
                    <select 
                      className={styles.formInput}
                      value={appForm.appStatus}
                      onChange={e => setAppForm({ ...appForm, appStatus: e.target.value as any })}
                    >
                      <option value="active">Aktif (Live di Store)</option>
                      <option value="inactive">Non-Aktif</option>
                    </select>
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>File Bukti Invoice</label>
                  <input 
                    type="file" 
                    accept="image/*,application/pdf"
                    ref={fileInputRef}
                    onChange={(e) => handleUploadInvoiceFile(e)}
                    className={styles.formInput}
                  />
                  {appForm.invoiceUrl && (
                    <span style={{ fontSize: "12px", color: "#16a34a" }}>✓ Invoice sudah terlampir</span>
                  )}
                </div>
              </div>
              <div className={styles.modalFooter}>
                <button type="button" className={styles.btnSecondary} onClick={() => setShowAddModal(false)}>
                  Batal
                </button>
                <button type="submit" className={styles.btnPrimary}>
                  {editingProject ? "Simpan Perubahan" : "Simpan Aplikasi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tagihan Perpanjangan Tahunan */}
      {showRenewalModal && activeRenewalProject && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>📅 Tagihan Perpanjangan Tahunan: {activeRenewalProject.projectName}</h3>
              <button className={styles.closeBtn} onClick={() => setShowRenewalModal(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                Catat biaya perpanjangan tahunan (maintenance / server / rilis lanjutan). Status aplikasi dapat disesuaikan aktif/non-aktif jika belum bayar.
              </p>

              {/* Form Tambah Tahun Baru */}
              <div className={styles.renewalBox}>
                <h4 style={{ margin: 0, fontSize: "14px" }}>+ Tambah Tahun Tagihan</h4>
                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tahun (misal: 2026, 2027, 2028)</label>
                    <input 
                      type="number" 
                      className={styles.formInput}
                      value={renewalForm.year}
                      onChange={e => setRenewalForm({ ...renewalForm, year: Number(e.target.value) })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Nominal Tagihan (Rp)</label>
                    <input 
                      type="number" 
                      className={styles.formInput}
                      value={renewalForm.amount}
                      onChange={e => setRenewalForm({ ...renewalForm, amount: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Catatan (Opsional)</label>
                  <input 
                    type="text" 
                    className={styles.formInput}
                    placeholder="Contoh: Perpanjangan akun developer & server"
                    value={renewalForm.notes}
                    onChange={e => setRenewalForm({ ...renewalForm, notes: e.target.value })}
                  />
                </div>
                <button type="button" className={styles.btnPrimary} onClick={handleAddRenewal} style={{ alignSelf: "flex-end" }}>
                  Tambahkan Tahun
                </button>
              </div>

              {/* Daftar Riwayat Perpanjangan */}
              <h4 style={{ margin: "8px 0 0 0", fontSize: "14px" }}>Daftar Perpanjangan Tercatat:</h4>
              {(!activeRenewalProject.annualRenewals || activeRenewalProject.annualRenewals.length === 0) ? (
                <div style={{ textAlign: "center", padding: "20px", color: "#94a3b8", fontSize: "13px" }}>
                  Belum ada catatan tahunan. Tambahkan tahun di atas.
                </div>
              ) : (
                activeRenewalProject.annualRenewals.map((item, idx) => (
                  <div key={idx} className={styles.renewalItem}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>Tahun {item.year}</div>
                      <div style={{ color: "#2563eb", fontWeight: 600 }}>Rp {item.amount.toLocaleString("id-ID")}</div>
                      {item.notes && <div style={{ fontSize: "12px", color: "#64748b" }}>{item.notes}</div>}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button 
                        onClick={() => handleToggleRenewalPaid(idx)}
                        className={item.isPaid ? styles.badgeLunas : styles.badgeBelumBayar}
                        style={{ fontSize: "12px", padding: "4px 10px" }}
                      >
                        {item.isPaid ? "✓ Lunas" : "Belum Bayar"}
                      </button>
                      <button 
                        className={`${styles.iconBtn} ${styles.iconBtnDelete}`} 
                        onClick={() => handleDeleteRenewal(idx)}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>delete</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className={styles.modalFooter}>
              <button className={styles.btnPrimary} onClick={() => setShowRenewalModal(false)}>
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Konfirmasi Pencairan & Bagi Hasil */}
      {showPayoutModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>💰 Pencairan & Bagi Hasil Dana (60% : 40%)</h3>
              <button className={styles.closeBtn} onClick={() => setShowPayoutModal(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                Anda akan mencairkan dan membagi dana dari <strong>{selectedProjectsData.length} aplikasi</strong> terpilih:
              </p>

              <div style={{ background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" }}>
                  {selectedProjectsData.map(p => (
                    <span key={p.id} style={{ background: "white", border: "1px solid #cbd5e1", padding: "3px 8px", borderRadius: "4px", fontSize: "12px", fontWeight: 600 }}>
                      {p.projectName}
                    </span>
                  ))}
                </div>
                <div className={styles.shareSplitRow}>
                  <span>Total Dana Dicairkan:</span>
                  <span style={{ fontWeight: 700, fontSize: "16px" }}>Rp {payoutSummary.total.toLocaleString("id-ID")}</span>
                </div>
                <div className={styles.shareSplitRow}>
                  <span style={{ color: "#2563eb", fontWeight: 600 }}>Hak Saya (60%):</span>
                  <span style={{ color: "#2563eb", fontWeight: 700, fontSize: "16px" }}>Rp {payoutSummary.myShare.toLocaleString("id-ID")}</span>
                </div>
                <div className={styles.shareSplitRow} style={{ borderTop: "none" }}>
                  <span style={{ color: "#64748b" }}>Hak Partner/Tim (40%):</span>
                  <span style={{ color: "#64748b", fontWeight: 600, fontSize: "15px" }}>Rp {payoutSummary.partnerShare.toLocaleString("id-ID")}</span>
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Tanggal Pencairan / Transfer</label>
                <input 
                  type="date" 
                  className={styles.formInput}
                  value={payoutForm.payoutDate}
                  onChange={e => setPayoutForm({ ...payoutForm, payoutDate: e.target.value })}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.formLabel}>Catatan Pencairan</label>
                <input 
                  type="text" 
                  className={styles.formInput}
                  placeholder="Contoh: Transfer bagi hasil batch rilis November 2026"
                  value={payoutForm.notes}
                  onChange={e => setPayoutForm({ ...payoutForm, notes: e.target.value })}
                />
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button className={styles.btnSecondary} onClick={() => setShowPayoutModal(false)}>
                Batal
              </button>
              <button className={styles.btnEmerald} onClick={handleConfirmPayout}>
                Konfirmasi Pencairan Dana
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Preview Invoice */}
      {activeInvoiceUrl && (
        <div className={styles.modalOverlay} onClick={() => setActiveInvoiceUrl(null)}>
          <div className={styles.modalContent} style={{ maxWidth: "800px" }} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Dokumen Invoice</h3>
              <button className={styles.closeBtn} onClick={() => setActiveInvoiceUrl(null)}>✕</button>
            </div>
            <div className={styles.modalBody} style={{ alignItems: "center", justifyContent: "center" }}>
              {activeInvoiceUrl.endsWith(".pdf") ? (
                <iframe src={activeInvoiceUrl} width="100%" height="500px" style={{ border: "none" }} />
              ) : (
                <img 
                  src={activeInvoiceUrl} 
                  alt="Invoice" 
                  style={{ maxWidth: "100%", maxHeight: "500px", borderRadius: "8px", objectFit: "contain" }} 
                />
              )}
            </div>
            <div className={styles.modalFooter}>
              <a href={activeInvoiceUrl} target="_blank" rel="noreferrer" className={styles.btnPrimary}>
                Buka di Tab Baru
              </a>
              <button className={styles.btnSecondary} onClick={() => setActiveInvoiceUrl(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
