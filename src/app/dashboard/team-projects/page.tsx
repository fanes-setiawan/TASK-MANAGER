"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import styles from "./team-projects.module.css";
import Link from "next/link";
import { 
  ProjectData, 
  AnnualRenewal, 
  TeamPayout,
  getProjects, 
  updateProject, 
  deleteProject,
  saveTeamPayout,
  getTeamPayouts,
  deleteTeamPayout
} from "@/lib/firebase/firestore";
import { auth } from "@/lib/firebase/client";
import { onAuthStateChanged } from "firebase/auth";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  Cell, 
  PieChart, 
  Pie, 
  Legend 
} from "recharts";

// Helper to format currency
const formatRupiah = (val: number) => `Rp ${Number(val || 0).toLocaleString("id-ID")}`;

// Helper to get renewal schedule based on release date (Poin: tagihan tahun berikutnya di bulan release)
const getAutoRenewalDetails = (project: ProjectData) => {
  if (project.annualRenewals && project.annualRenewals.length > 0) {
    return project.annualRenewals;
  }

  // Pre-generate upcoming renewal based on release date
  let nextYear = new Date().getFullYear() + 1;
  let releaseMonthName = "November";

  if (project.releaseDate) {
    try {
      const parts = project.releaseDate.split("-");
      if (parts.length >= 2) {
        const year = parseInt(parts[0], 10);
        const monthNum = parseInt(parts[1], 10) - 1;
        if (!isNaN(year)) nextYear = year + 1;
        const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
        if (monthNum >= 0 && monthNum < 12) releaseMonthName = monthNames[monthNum];
      }
    } catch (e) {
      // fallback
    }
  }

  return [
    {
      year: nextYear,
      amount: 500000, // Nominal otomatis terisi (default)
      isPaid: false,
      paidDate: "",
      notes: `Tagihan perpanjangan tahunan (Jatuh tempo: ${releaseMonthName} ${nextYear})`
    }
  ];
};

export default function TeamProjectsPage() {
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [payouts, setPayouts] = useState<TeamPayout[]>([]);
  const [userId, setUserId] = useState<string>("");

  // Navigation Tabs: "table" | "renewals" | "analytics" | "payouts"
  const [activeTab, setActiveTab] = useState<"table" | "renewals" | "analytics" | "payouts">("table");

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [appStatusFilter, setAppStatusFilter] = useState("All");
  const [serviceCategoryFilter, setServiceCategoryFilter] = useState("All");
  const [withdrawnFilter, setWithdrawnFilter] = useState("All");

  // Selection for Payout
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);

  // Modals state
  const [editingProject, setEditingProject] = useState<ProjectData | null>(null);
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [activeRenewalProject, setActiveRenewalProject] = useState<ProjectData | null>(null);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [activeInvoiceUrl, setActiveInvoiceUrl] = useState<string | null>(null);

  // Proposal Document Dialog Modal (Poin: Tampilkan saja dialog dan ada download, jangan full diarahkan ke halaman lain)
  const [previewProposalProject, setPreviewProposalProject] = useState<ProjectData | null>(null);

  // Toast / Feedback State
  const [toastMessage, setToastMessage] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3000);
  };

  // Edit App Form State
  const [editForm, setEditForm] = useState({
    projectName: "",
    clientName: "",
    phone: "",
    serviceCategory: "Jasa Rilis Aplikasi",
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

  // Renewal Form State
  const [renewalForm, setRenewalForm] = useState({
    year: new Date().getFullYear() + 1,
    amount: 500000, // Nominal otomatis terisi
    isPaid: false,
    paidDate: "",
    notes: ""
  });

  // Payout Form State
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

  // Comprehensive Financial Metrics
  const metrics = useMemo(() => {
    let totalApps = projects.length;
    let activeApps = 0;
    
    let initialTotalCost = 0;
    let initialCollected = 0;
    let initialUnpaid = 0;

    let renewalTotalCost = 0;
    let renewalCollected = 0;
    let renewalUnpaid = 0;

    let myShareTotal = 0;
    let partnerShareTotal = 0;

    let readyToWithdrawAmount = 0;
    let withdrawnAmount = 0;

    projects.forEach(p => {
      if (p.appStatus !== "inactive") activeApps++;

      const cost = Number(p.totalCost) || 0;
      const dp = Number(p.downPayment) || 0;
      initialTotalCost += cost;

      let pInitialCollected = 0;
      if (p.paymentStatus === "Lunas") {
        pInitialCollected = cost;
      } else if (p.paymentStatus === "DP") {
        pInitialCollected = dp;
      }
      initialCollected += pInitialCollected;
      initialUnpaid += Math.max(0, cost - pInitialCollected);

      // Annual renewals (uangnya masuk ke pendapatan)
      let pRenewalCollected = 0;
      let pRenewalUnpaid = 0;
      (p.annualRenewals || []).forEach(r => {
        const rAmount = Number(r.amount) || 0;
        renewalTotalCost += rAmount;
        if (r.isPaid) {
          pRenewalCollected += rAmount;
        } else {
          pRenewalUnpaid += rAmount;
        }
      });
      renewalCollected += pRenewalCollected;
      renewalUnpaid += pRenewalUnpaid;

      const pTotalCollected = pInitialCollected + pRenewalCollected;
      const myPercent = p.mySharePercentage !== undefined ? Number(p.mySharePercentage) : 60;
      const partnerPercent = 100 - myPercent;

      myShareTotal += (pTotalCollected * myPercent) / 100;
      partnerShareTotal += (pTotalCollected * partnerPercent) / 100;

      if (p.isWithdrawn) {
        withdrawnAmount += pTotalCollected;
      } else {
        readyToWithdrawAmount += pTotalCollected;
      }
    });

    const totalCollected = initialCollected + renewalCollected;
    const totalUnpaid = initialUnpaid + renewalUnpaid;
    const totalGrandRevenue = totalCollected + totalUnpaid;

    const paidPercent = totalGrandRevenue > 0 ? Math.round((totalCollected / totalGrandRevenue) * 100) : 0;
    const unpaidPercent = 100 - paidPercent;

    return {
      totalApps,
      activeApps,
      inactiveApps: totalApps - activeApps,
      initialTotalCost,
      initialCollected,
      initialUnpaid,
      renewalTotalCost,
      renewalCollected,
      renewalUnpaid,
      totalCollected,
      totalUnpaid,
      totalGrandRevenue,
      paidPercent,
      unpaidPercent,
      myShareTotal,
      partnerShareTotal,
      readyToWithdrawAmount,
      withdrawnAmount
    };
  }, [projects]);

  // Filtered Projects for Table
  const filteredProjects = useMemo(() => {
    return projects.filter(p => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch = !q || 
        (p.projectName && p.projectName.toLowerCase().includes(q)) ||
        (p.clientName && p.clientName.toLowerCase().includes(q)) ||
        (p.phone && p.phone.toLowerCase().includes(q));

      const matchStatus = statusFilter === "All" || p.paymentStatus === statusFilter;
      const matchAppStatus = appStatusFilter === "All" || (p.appStatus || "active") === appStatusFilter;
      const matchCategory = serviceCategoryFilter === "All" || (p.serviceCategory || "Jasa Rilis Aplikasi") === serviceCategoryFilter;
      const matchWithdrawn = withdrawnFilter === "All" || 
        (withdrawnFilter === "withdrawn" && p.isWithdrawn) ||
        (withdrawnFilter === "ready" && !p.isWithdrawn);

      return matchSearch && matchStatus && matchAppStatus && matchCategory && matchWithdrawn;
    });
  }, [projects, searchQuery, statusFilter, appStatusFilter, serviceCategoryFilter, withdrawnFilter]);

  // Copy Phone Helper
  const handleCopyPhone = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    showToast(`Nomor telepon disalin: ${phone}`);
  };

  // Open Edit Modal
  const handleOpenEdit = (p: ProjectData) => {
    setEditingProject(p);
    const myShare = p.mySharePercentage !== undefined ? p.mySharePercentage : 60;
    setEditForm({
      projectName: p.projectName || "",
      clientName: p.clientName || "",
      phone: p.phone || "",
      serviceCategory: p.serviceCategory || "Jasa Rilis Aplikasi",
      uploadDate: p.uploadDate || "",
      releaseDate: p.releaseDate || "",
      totalCost: Number(p.totalCost) || 0,
      downPayment: Number(p.downPayment) || 0,
      paymentStatus: (p.paymentStatus as any) || "Lunas",
      appStatus: (p.appStatus as any) || "active",
      mySharePercentage: myShare,
      partnerSharePercentage: 100 - myShare,
      invoiceUrl: p.invoiceUrl || "",
      notes: (p as any).notes || ""
    });
  };

  // Save Edit
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject?.id) return;
    if (!editForm.projectName.trim()) {
      alert("Nama aplikasi wajib diisi!");
      return;
    }

    try {
      const remainingPayment = Math.max(0, editForm.totalCost - editForm.downPayment);
      const payload: Partial<ProjectData> = {
        projectName: editForm.projectName.trim(),
        clientName: editForm.clientName.trim(),
        company: editForm.clientName.trim(),
        phone: editForm.phone.trim(),
        serviceCategory: editForm.serviceCategory,
        uploadDate: editForm.uploadDate,
        releaseDate: editForm.releaseDate,
        totalCost: Number(editForm.totalCost) || 0,
        downPayment: Number(editForm.downPayment) || 0,
        remainingPayment,
        paymentStatus: editForm.paymentStatus,
        appStatus: editForm.appStatus,
        mySharePercentage: Number(editForm.mySharePercentage) || 60,
        partnerSharePercentage: 100 - (Number(editForm.mySharePercentage) || 60),
        invoiceUrl: editForm.invoiceUrl,
        documentSettings: {
          ...(editingProject.documentSettings || {}),
          customProjectName: editForm.projectName.trim(),
          customClientName: editForm.clientName.trim(),
        }
      };

      await updateProject(editingProject.id, payload);
      setEditingProject(null);
      await loadData(userId);
      showToast("Perubahan aplikasi berhasil disimpan!");
    } catch (err: any) {
      alert("Gagal menyimpan perubahan: " + err.message);
    }
  };

  // Quick Toggle Status Pembayaran
  const handleUpdatePaymentStatus = async (projectId: string, newStatus: any) => {
    try {
      await updateProject(projectId, { paymentStatus: newStatus });
      setProjects(prev => prev.map(p => p.id === projectId ? { ...p, paymentStatus: newStatus } : p));
      showToast(`Status pembayaran diperbarui ke ${newStatus}`);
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
      showToast(`Status rilis diubah ke ${newStatus === "active" ? "Aktif" : "Non-Aktif"}`);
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
      showToast("Aplikasi berhasil dihapus.");
    } catch (e) {
      alert("Gagal menghapus aplikasi");
    }
  };

  // Upload Invoice Attachment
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
            showToast("Invoice berhasil diunggah!");
          } else {
            setEditForm(prev => ({ ...prev, invoiceUrl: data.url }));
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
    
    // Auto calculate renewal year and month based on release date
    let autoYear = new Date().getFullYear() + 1;
    let autoMonthName = "November";
    if (p.releaseDate) {
      const parts = p.releaseDate.split("-");
      if (parts.length >= 2) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (!isNaN(y)) autoYear = y + 1;
        const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
        if (m >= 0 && m < 12) autoMonthName = monthNames[m];
      }
    }

    setRenewalForm({
      year: autoYear,
      amount: 500000,
      isPaid: false,
      paidDate: "",
      notes: `Perpanjangan tahunan (Jatuh tempo: ${autoMonthName} ${autoYear})`
    });
    setShowRenewalModal(true);
  };

  const handleAddRenewal = async (targetProjectId?: string) => {
    const proj = targetProjectId 
      ? projects.find(p => p.id === targetProjectId) 
      : activeRenewalProject;

    if (!proj || !proj.id) return;
    const existing = proj.annualRenewals || [];
    const newEntry: AnnualRenewal = {
      year: Number(renewalForm.year),
      amount: Number(renewalForm.amount) || 500000,
      isPaid: renewalForm.isPaid,
      paidDate: renewalForm.isPaid ? (renewalForm.paidDate || new Date().toISOString().split("T")[0]) : "",
      notes: renewalForm.notes
    };
    const updated = [...existing, newEntry].sort((a, b) => a.year - b.year);
    try {
      await updateProject(proj.id, { annualRenewals: updated });
      if (activeRenewalProject?.id === proj.id) {
        setActiveRenewalProject({ ...proj, annualRenewals: updated });
      }
      setProjects(prev => prev.map(p => p.id === proj.id ? { ...p, annualRenewals: updated } : p));
      showToast(`Tahun ${newEntry.year} ditambahkan untuk ${proj.projectName}`);
      setRenewalForm(prev => ({ ...prev, year: prev.year + 1, notes: "" }));
    } catch (e) {
      alert("Gagal menambahkan tagihan perpanjangan.");
    }
  };

  const handleToggleRenewalPaid = async (project: ProjectData, renewalIndex: number) => {
    if (!project.id) return;
    const renewals = [...(project.annualRenewals || [])];
    if (!renewals[renewalIndex]) return;

    renewals[renewalIndex].isPaid = !renewals[renewalIndex].isPaid;
    if (renewals[renewalIndex].isPaid && !renewals[renewalIndex].paidDate) {
      renewals[renewalIndex].paidDate = new Date().toISOString().split("T")[0];
    }

    try {
      await updateProject(project.id, { annualRenewals: renewals });
      if (activeRenewalProject?.id === project.id) {
        setActiveRenewalProject({ ...project, annualRenewals: renewals });
      }
      setProjects(prev => prev.map(p => p.id === project.id ? { ...p, annualRenewals: renewals } : p));
      showToast(`Status perpanjangan diperbarui: ${renewals[renewalIndex].isPaid ? "Lunas" : "Belum Bayar"}`);
    } catch (e) {
      alert("Gagal memperbarui status perpanjangan.");
    }
  };

  const handleDeleteRenewal = async (project: ProjectData, renewalIndex: number) => {
    if (!project.id) return;
    const renewals = (project.annualRenewals || []).filter((_, i) => i !== renewalIndex);
    try {
      await updateProject(project.id, { annualRenewals: renewals });
      if (activeRenewalProject?.id === project.id) {
        setActiveRenewalProject({ ...project, annualRenewals: renewals });
      }
      setProjects(prev => prev.map(p => p.id === project.id ? { ...p, annualRenewals: renewals } : p));
      showToast("Tahun perpanjangan dihapus.");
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
    let myShare = 0;
    let partnerShare = 0;

    selectedProjectsData.forEach(p => {
      const cost = Number(p.totalCost) || 0;
      const dp = Number(p.downPayment) || 0;
      let pCollected = p.paymentStatus === "Lunas" ? cost : (p.paymentStatus === "DP" ? dp : 0);
      
      (p.annualRenewals || []).forEach(r => {
        if (r.isPaid) pCollected += Number(r.amount) || 0;
      });

      total += pCollected;
      const myPercent = p.mySharePercentage !== undefined ? Number(p.mySharePercentage) : 60;
      myShare += (pCollected * myPercent) / 100;
      partnerShare += (pCollected * (100 - myPercent)) / 100;
    });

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

      showToast(`Pencairan berhasil dicatat! Hak Anda: Rp ${payoutSummary.myShare.toLocaleString("id-ID")}`);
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
      showToast("Pencairan berhasil dibatalkan.");
    } catch (e) {
      alert("Gagal membatalkan pencairan");
    }
  };

  // Chart Data Preparation
  const barChartData = useMemo(() => {
    return projects.map(p => {
      const initialPaid = p.paymentStatus === "Lunas" ? (Number(p.totalCost) || 0) : (p.paymentStatus === "DP" ? (Number(p.downPayment) || 0) : 0);
      let renewalPaid = 0;
      (p.annualRenewals || []).forEach(r => {
        if (r.isPaid) renewalPaid += Number(r.amount) || 0;
      });
      return {
        name: p.projectName.length > 12 ? p.projectName.substring(0, 10) + "..." : p.projectName,
        fullName: p.projectName,
        "Rilis Awal": initialPaid,
        "Perpanjangan": renewalPaid,
        total: initialPaid + renewalPaid
      };
    });
  }, [projects]);

  const paymentPieData = useMemo(() => {
    return [
      { name: "Sudah Lunas", value: metrics.totalCollected, color: "#10b981" },
      { name: "Belum Lunas", value: metrics.totalUnpaid, color: "#f97316" }
    ];
  }, [metrics]);

  return (
    <div className={styles.container}>
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: "fixed",
          top: "24px",
          right: "24px",
          background: "#0f172a",
          color: "white",
          padding: "12px 20px",
          borderRadius: "8px",
          boxShadow: "0 10px 15px -3px rgba(0,0,0,0.2)",
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "13px",
          fontWeight: 600,
          animation: "fadeIn 0.2s"
        }}>
          <span className="material-symbols-outlined" style={{ color: "#34d399", fontSize: "18px" }}>check_circle</span>
          {toastMessage}
        </div>
      )}

      {/* Header with Navigation Tabs */}
      <div className={styles.headerRow}>
        <div className={styles.headerLeft}>
          <h2>
            <span className="material-symbols-outlined" style={{ color: "#2563eb", fontSize: "28px" }}>
              diversity_3
            </span>
            Project Tim & Investasi (Release Tracker)
          </h2>
          <p>Pelacakan rilis aplikasi, bagi hasil pendapatan, invoice proposal, dan perpanjangan tahunan.</p>
        </div>

        {/* Navigation Tabs */}
        <div className={styles.headerNavTabs}>
          <button 
            className={`${styles.tabBtn} ${activeTab === "table" ? styles.tabBtnActive : ""}`} 
            onClick={() => setActiveTab("table")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>table_chart</span>
            Tabel Aplikasi
          </button>
          <button 
            className={`${styles.tabBtn} ${activeTab === "renewals" ? styles.tabBtnActive : ""}`} 
            onClick={() => setActiveTab("renewals")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>event_repeat</span>
            Tagihan Perpanjangan
          </button>
          <button 
            className={`${styles.tabBtn} ${activeTab === "analytics" ? styles.tabBtnActive : ""}`} 
            onClick={() => setActiveTab("analytics")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>bar_chart</span>
            Grafik & Pendapatan
          </button>
          <button 
            className={`${styles.tabBtn} ${activeTab === "payouts" ? styles.tabBtnActive : ""}`} 
            onClick={() => setActiveTab("payouts")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>history_edu</span>
            Riwayat Pencairan ({payouts.length})
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className={styles.summaryGrid}>
        <div className={styles.summaryCard}>
          <div className={styles.summaryCardTop}>
            <span className={styles.summaryLabel}>Total Aplikasi Tim</span>
            <span className={`material-symbols-outlined ${styles.summaryIcon}`} style={{ color: "#2563eb", background: "#eff6ff" }}>
              apps
            </span>
          </div>
          <div className={styles.summaryValue}>{metrics.totalApps} Aplikasi</div>
          <div className={styles.summarySubtext}>
            <span style={{ color: "#16a34a", fontWeight: 700 }}>● {metrics.activeApps} Aktif</span>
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
          <div className={styles.summaryValue}>{formatRupiah(metrics.totalCollected)}</div>
          <div className={styles.summarySubtext}>
            <span>Dari total tagihan {formatRupiah(metrics.totalGrandRevenue)}</span>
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
            <span style={{ color: "#2563eb", fontWeight: 700 }}>{formatRupiah(metrics.myShareTotal)}</span>
          </div>
          <div className={styles.shareSplitRow} style={{ borderTop: "none", paddingTop: "0" }}>
            <span style={{ color: "#64748b" }}>Hak Tim/Partner (40%):</span>
            <span style={{ color: "#64748b", fontWeight: 600 }}>{formatRupiah(metrics.partnerShareTotal)}</span>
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
            {formatRupiah(metrics.readyToWithdrawAmount)}
          </div>
          <div className={styles.summarySubtext}>
            <span>Siap Dicairkan (Belum Dibagi)</span>
          </div>
        </div>
      </div>

      {/* Payment Progress Bar */}
      <div className={styles.paymentProgressBarCard}>
        <div className={styles.paymentProgressHeader}>
          <div className={styles.paymentProgressTitle}>
            <span className="material-symbols-outlined" style={{ color: "#2563eb", fontSize: "20px" }}>trending_up</span>
            Progres Pembayaran Tagihan
          </div>
          <div className={styles.paymentProgressLegend}>
            <div className={styles.legendItem}>
              <span className={styles.legendDotPaid}></span>
              <span><strong>Sudah Lunas:</strong> {formatRupiah(metrics.totalCollected)} ({metrics.paidPercent}%)</span>
            </div>
            <div className={styles.legendItem}>
              <span className={styles.legendDotUnpaid}></span>
              <span><strong>Belum Lunas:</strong> {formatRupiah(metrics.totalUnpaid)} ({metrics.unpaidPercent}%)</span>
            </div>
          </div>
        </div>
        <div className={styles.multiProgressBar}>
          <div 
            className={styles.progressSegmentPaid} 
            style={{ width: `${metrics.paidPercent}%` }}
            title={`Sudah Lunas: ${formatRupiah(metrics.totalCollected)} (${metrics.paidPercent}%)`}
          ></div>
          <div 
            className={styles.progressSegmentUnpaid} 
            style={{ width: `${metrics.unpaidPercent}%` }}
            title={`Belum Lunas: ${formatRupiah(metrics.totalUnpaid)} (${metrics.unpaidPercent}%)`}
          ></div>
        </div>
      </div>

      {/* TAB 1: Tabel Aplikasi */}
      {activeTab === "table" && (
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
                {searchQuery && (
                  <button className={styles.clearSearchBtn} onClick={() => setSearchQuery("")}>✕</button>
                )}
              </div>

              {/* Service Category Filter */}
              <select 
                value={serviceCategoryFilter} 
                onChange={e => setServiceCategoryFilter(e.target.value)}
                className={styles.filterSelect}
              >
                <option value="All">Semua Jenis Layanan</option>
                <option value="Jasa Rilis Aplikasi">🚀 Jasa Rilis Aplikasi</option>
                <option value="Update Aplikasi">🔄 Update Aplikasi</option>
                <option value="Jasa Pembuatan Akun">👤 Jasa Pembuatan Akun</option>
              </select>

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
                <option value="All">Semua Status Pencairan</option>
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
                    style={{ padding: "6px 14px", fontSize: "12px" }}
                    onClick={() => setShowPayoutModal(true)}
                  >
                    Cairkan Dana Terpilih
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Table Container with Horizontal Scroll */}
          <div className={styles.tableScrollWrapper}>
            <table className={styles.sheetTable}>
              <thead>
                <tr className={styles.superHeaderRow}>
                  <th style={{ width: "38px" }}>
                    <input 
                      type="checkbox" 
                      onChange={e => handleSelectAll(e.target.checked)}
                      checked={selectedProjectIds.length > 0 && selectedProjectIds.length === filteredProjects.filter(p => !p.isWithdrawn).length}
                    />
                  </th>
                  <th style={{ width: "230px" }} className={styles.leftAlign}>NAMA APLIKASI</th>
                  <th colSpan={2}>PENITIP / KLIEN</th>
                  <th colSpan={2}>TANGGAL</th>
                  <th colSpan={3}>TAGIHAN</th>
                  <th style={{ width: "130px" }}>KETERANGAN</th>
                  <th style={{ width: "120px" }}>PROPOSAL / FILE</th>
                  <th style={{ width: "110px" }}>TAHUNAN</th>
                  <th style={{ width: "100px" }}>PENCAIRAN</th>
                  <th style={{ width: "90px" }}>AKSI</th>
                </tr>
                <tr className={styles.subHeaderRow}>
                  <th></th>
                  <th className={styles.leftAlign}>Aplikasi & Layanan</th>
                  <th>Nama Penitip</th>
                  <th>No. HP / WA</th>
                  <th>Upload</th>
                  <th>Release</th>
                  <th>Total Biaya</th>
                  <th>Down Payment (DP)</th>
                  <th>Kekurangan</th>
                  <th>Status Bayar</th>
                  <th>Dokumen</th>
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
                      <p style={{ margin: "0 0 8px 0", fontWeight: 600 }}>Belum ada aplikasi tim ditemukan.</p>
                      <p style={{ margin: "0 0 16px 0", fontSize: "13px", color: "#64748b" }}>
                        Untuk menambahkan project tim baru, silakan buka menu <strong>New Project</strong> dan pilih tipe <strong>Project Tim</strong>.
                      </p>
                      <Link href="/dashboard/new-project" className={styles.btnPrimary}>
                        Buka New Project
                      </Link>
                    </td>
                  </tr>
                ) : (
                  filteredProjects.map((p) => {
                    const cost = Number(p.totalCost) || 0;
                    const dp = Number(p.downPayment) || 0;
                    const remaining = Math.max(0, cost - dp);
                    const isSelected = p.id ? selectedProjectIds.includes(p.id) : false;
                    const renewalsCount = (p.annualRenewals || []).length;
                    const category = p.serviceCategory || "Jasa Rilis Aplikasi";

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

                        {/* Nama Aplikasi & Layanan */}
                        <td className={styles.leftAlign}>
                          <div className={styles.appNameCol}>
                            <span className={styles.appNameText}>{p.projectName}</span>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <div 
                                className={p.appStatus === "inactive" ? styles.statusInactivePill : styles.statusActivePill}
                                onClick={() => handleToggleAppStatus(p)}
                                title="Klik untuk ubah status Aktif / Non-Aktif"
                              >
                                <span style={{ fontSize: "10px" }}>●</span>
                                {p.appStatus === "inactive" ? "Non-Aktif" : "Aktif"}
                              </div>

                              {/* Service Category Badge */}
                              <span className={
                                category === "Update Aplikasi" ? styles.categoryBadgeUpdate :
                                category === "Jasa Pembuatan Akun" ? styles.categoryBadgeAkun :
                                styles.categoryBadgeRilis
                              }>
                                {category === "Update Aplikasi" ? "🔄 Update" :
                                 category === "Jasa Pembuatan Akun" ? "👤 Akun" : "🚀 Rilis"}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Client Nama */}
                        <td className={styles.leftAlign}>
                          <span style={{ fontWeight: 600, color: "#1e293b" }}>{p.clientName || "-"}</span>
                        </td>

                        {/* Client Nomor + Copy Icon */}
                        <td>
                          {p.phone ? (
                            <div className={styles.phoneWrapper}>
                              <a 
                                href={`https://wa.me/${p.phone.replace(/\D/g, "")}`} 
                                target="_blank" 
                                rel="noreferrer" 
                                className={styles.phoneLink}
                                title="Chat via WhatsApp"
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: "14px", color: "#25d366" }}>chat</span>
                                {p.phone}
                              </a>
                              <button 
                                className={styles.copyPhoneBtn}
                                onClick={(e) => handleCopyPhone(p.phone, e)}
                                title="Salin Nomor Telepon"
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: "15px" }}>content_copy</span>
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8", textAlign: "center", display: "block" }}>-</span>
                          )}
                        </td>

                        {/* Tanggal Upload */}
                        <td style={{ textAlign: "center", fontSize: "12px", color: "#475569" }}>
                          {p.uploadDate || "-"}
                        </td>

                        {/* Tanggal Release */}
                        <td style={{ textAlign: "center", fontSize: "12px", color: "#475569" }}>
                          {p.releaseDate || "-"}
                        </td>

                        {/* Total Biaya */}
                        <td style={{ fontWeight: 700, textAlign: "right" }}>
                          {formatRupiah(cost)}
                        </td>

                        {/* DP */}
                        <td style={{ textAlign: "right", color: dp > 0 ? "#059669" : "#64748b", fontWeight: 600 }}>
                          {formatRupiah(dp)}
                        </td>

                        {/* Kekurangan */}
                        <td style={{ textAlign: "right", color: remaining > 0 ? "#dc2626" : "#64748b", fontWeight: 600 }}>
                          {formatRupiah(remaining)}
                        </td>

                        {/* Status Bayar */}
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

                        {/* Proposal / File (Poin: Tampilkan dialog pratinjau & download) */}
                        <td>
                          <div className={styles.docActionsCol}>
                            {/* Tombol Lihat Proposal (Buka Dialog Modal di halaman yang sama) */}
                            <button 
                              className={styles.btnActionIcon} 
                              onClick={() => setPreviewProposalProject(p)}
                              title="Lihat Pratinjau Proposal (Modal Dialog)"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "#2563eb" }}>
                                visibility
                              </span>
                            </button>

                            {/* Tombol Bukti Invoice */}
                            {p.invoiceUrl ? (
                              <button 
                                className={styles.btnActionIcon} 
                                onClick={() => setActiveInvoiceUrl(p.invoiceUrl!)}
                                title="Lihat Bukti Invoice"
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "#7c3aed" }}>
                                  receipt_long
                                </span>
                              </button>
                            ) : (
                              <label className={styles.btnActionIcon} title="Upload Bukti Invoice" style={{ cursor: "pointer" }}>
                                <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "#94a3b8" }}>upload_file</span>
                                <input 
                                  type="file" 
                                  accept="image/*,application/pdf" 
                                  style={{ display: "none" }} 
                                  onChange={(e) => handleUploadInvoiceFile(e, p.id)} 
                                />
                              </label>
                            )}
                          </div>
                        </td>

                        {/* Perpanjangan Tahunan */}
                        <td style={{ textAlign: "center" }}>
                          <button 
                            className={styles.iconBtn} 
                            onClick={() => handleOpenRenewals(p)}
                            style={{ gap: "4px", padding: "4px 8px", fontSize: "11px", fontWeight: 600, width: "100%" }}
                            title="Kelola Tagihan Perpanjangan Tahunan"
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: "16px", color: renewalsCount > 0 ? "#d97706" : "#94a3b8" }}>
                              event_repeat
                            </span>
                            <span>({renewalsCount})</span>
                          </button>
                        </td>

                        {/* Pencairan Status */}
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
      )}

      {/* TAB 2: Tagihan Perpanjangan Tahunan (Poin: Menu tersendiri, nominal otomatis, bulan release) */}
      {activeTab === "renewals" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* Renewals Header Bar */}
          <div className={styles.renewalsHeaderBar}>
            <div>
              <h3 style={{ margin: "0 0 4px 0", fontSize: "17px", color: "#0f172a", fontWeight: 700 }}>
                Tagihan Perpanjangan Tahunan Aplikasi
              </h3>
              <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                Tagihan otomatis jatuh tempo di bulan yang sama dengan tanggal rilis tahun berikutnya. Pendapatan lunas otomatis diakumulasikan ke omset total.
              </p>
            </div>
            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#16a34a", background: "#dcfce7", padding: "6px 14px", borderRadius: "8px" }}>
                Terkumpul: {formatRupiah(metrics.renewalCollected)}
              </span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#ea580c", background: "#ffedd5", padding: "6px 14px", borderRadius: "8px" }}>
                Belum Bayar: {formatRupiah(metrics.renewalUnpaid)}
              </span>
            </div>
          </div>

          {/* Renewals Table */}
          <div className={styles.tableScrollWrapper}>
            <table className={styles.sheetTable}>
              <thead>
                <tr className={styles.subHeaderRow}>
                  <th className={styles.leftAlign} style={{ width: "230px" }}>Nama Aplikasi</th>
                  <th className={styles.leftAlign} style={{ width: "160px" }}>Client</th>
                  <th style={{ width: "130px" }}>Tgl Release Asal</th>
                  <th style={{ width: "120px" }}>Tahun Tagihan</th>
                  <th style={{ width: "150px" }}>Nominal Tagihan</th>
                  <th style={{ width: "150px" }}>Status Pembayaran</th>
                  <th style={{ width: "140px" }}>Tanggal Bayar</th>
                  <th className={styles.leftAlign}>Jadwal / Catatan</th>
                  <th style={{ width: "100px" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {projects.flatMap(p => {
                  const items = getAutoRenewalDetails(p);
                  return items.map((r, rIdx) => ({ project: p, renewal: r, index: rIdx, isSaved: !!(p.annualRenewals && p.annualRenewals.length > 0) }));
                }).length === 0 ? (
                  <tr>
                    <td colSpan={9} className={styles.emptyState}>
                      <span className={`material-symbols-outlined ${styles.emptyStateIcon}`}>event_busy</span>
                      <p style={{ margin: "0 0 8px 0", fontWeight: 600 }}>Belum ada catatan tagihan perpanjangan tahunan.</p>
                    </td>
                  </tr>
                ) : (
                  projects.flatMap(p => {
                    const items = getAutoRenewalDetails(p);
                    return items.map((r, rIdx) => {
                      const isSaved = !!(p.annualRenewals && p.annualRenewals.length > 0);
                      return (
                        <tr key={`${p.id}-${rIdx}`}>
                          <td className={styles.leftAlign}>
                            <span style={{ fontWeight: 700, color: "#0f172a" }}>{p.projectName}</span>
                          </td>
                          <td className={styles.leftAlign}>
                            <span>{p.clientName || "-"}</span>
                          </td>
                          <td style={{ textAlign: "center", fontSize: "12px", color: "#64748b" }}>
                            {p.releaseDate || "-"}
                          </td>
                          <td style={{ textAlign: "center", fontWeight: 700, fontSize: "14px" }}>
                            Tahun {r.year}
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 700, color: "#2563eb" }}>
                            {formatRupiah(r.amount)}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <button 
                              onClick={async () => {
                                if (!isSaved) {
                                  // Save default schedule first, then toggle
                                  await handleAddRenewal(p.id);
                                } else {
                                  handleToggleRenewalPaid(p, rIdx);
                                }
                              }}
                              className={r.isPaid ? styles.badgeLunas : styles.badgeBelumBayar}
                              title="Klik untuk ubah status lunas/belum lunas"
                              style={{ cursor: "pointer" }}
                            >
                              {r.isPaid ? "✓ LUNAS" : "BELUM BAYAR"}
                            </button>
                          </td>
                          <td style={{ textAlign: "center", fontSize: "12px", color: "#64748b" }}>
                            {r.paidDate || "-"}
                          </td>
                          <td className={styles.leftAlign} style={{ fontSize: "12px", color: "#475569" }}>
                            {r.notes || "-"}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <button 
                              className={`${styles.iconBtn} ${styles.iconBtnDelete}`}
                              onClick={() => handleDeleteRenewal(p, rIdx)}
                              title="Hapus tahun tagihan ini"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>delete</span>
                            </button>
                          </td>
                        </tr>
                      );
                    });
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Grafik & Analitik Pendapatan */}
      {activeTab === "analytics" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* Revenue Breakdown Cards */}
          <div className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>Total Omset Keseluruhan</span>
              <div className={styles.summaryValue} style={{ color: "#2563eb" }}>
                {formatRupiah(metrics.totalGrandRevenue)}
              </div>
              <span className={styles.summarySubtext}>Rilis Awal + Perpanjangan Tahunan</span>
            </div>

            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>Pendapatan Rilis Awal</span>
              <div className={styles.summaryValue} style={{ color: "#059669" }}>
                {formatRupiah(metrics.initialCollected)}
              </div>
              <span className={styles.summarySubtext}>Terkumpul dari biaya pembuatan & rilis</span>
            </div>

            <div className={styles.summaryCard}>
              <span className={styles.summaryLabel}>Pendapatan Perpanjangan</span>
              <div className={styles.summaryValue} style={{ color: "#7c3aed" }}>
                {formatRupiah(metrics.renewalCollected)}
              </div>
              <span className={styles.summarySubtext}>Terkumpul dari tagihan tahunan</span>
            </div>
          </div>

          {/* Charts Grid */}
          <div className={styles.chartsGrid}>
            {/* Bar Chart: Revenue Per Application */}
            <div className={styles.chartCard}>
              <div className={styles.chartCardHeader}>
                <div className={styles.chartTitle}>
                  <span className="material-symbols-outlined" style={{ color: "#2563eb" }}>bar_chart</span>
                  Pendapatan per Aplikasi (Rilis Awal vs Perpanjangan)
                </div>
              </div>
              <div style={{ width: "100%", height: 320 }}>
                {barChartData.length === 0 ? (
                  <div className={styles.emptyState}>Belum ada data grafik</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barChartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(val) => `Rp ${val / 1000}k`} />
                      <Tooltip formatter={(value: any) => formatRupiah(Number(value))} />
                      <Legend />
                      <Bar dataKey="Rilis Awal" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Perpanjangan" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Pie Chart: Payment Status Distribution */}
            <div className={styles.chartCard}>
              <div className={styles.chartCardHeader}>
                <div className={styles.chartTitle}>
                  <span className="material-symbols-outlined" style={{ color: "#10b981" }}>pie_chart</span>
                  Status Pelunasan Tagihan
                </div>
              </div>
              <div style={{ width: "100%", height: 320, display: "flex", flexDirection: "column", alignItems: "center" }}>
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={paymentPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={85}
                      paddingAngle={4}
                    >
                      {paymentPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: any) => formatRupiah(Number(value))} />
                  </PieChart>
                </ResponsiveContainer>
                <div style={{ display: "flex", gap: "16px", fontSize: "12px", marginTop: "10px" }}>
                  <span style={{ color: "#10b981", fontWeight: 700 }}>● Lunas: {metrics.paidPercent}%</span>
                  <span style={{ color: "#f97316", fontWeight: 700 }}>● Belum: {metrics.unpaidPercent}%</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Riwayat Pencairan */}
      {activeTab === "payouts" && (
        <div className={styles.tableScrollWrapper} style={{ padding: "20px" }}>
          <h3 style={{ margin: "0 0 16px 0", fontSize: "17px", color: "#0f172a", fontWeight: 700 }}>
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
                          <span key={i} style={{ background: "#f1f5f9", padding: "2px 8px", borderRadius: "4px", fontSize: "12px", fontWeight: 600 }}>
                            {name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>
                      {formatRupiah(pay.totalCollected || 0)}
                    </td>
                    <td style={{ textAlign: "right", color: "#2563eb", fontWeight: 700 }}>
                      {formatRupiah(pay.myShareAmount || 0)}
                    </td>
                    <td style={{ textAlign: "right", color: "#64748b" }}>
                      {formatRupiah(pay.partnerShareAmount || 0)}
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

      {/* MODAL 1: Dialog Pratinjau Proposal & Download (Poin: Tampilkan saja dialog dan ada download, jangan full diarahkan ke halaman lain) */}
      {previewProposalProject && (
        <div className={styles.modalOverlay} onClick={() => setPreviewProposalProject(null)}>
          <div 
            className={styles.modalContent} 
            style={{ maxWidth: "960px", width: "95vw", height: "92vh", borderRadius: "14px" }}
            onClick={e => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="material-symbols-outlined" style={{ color: "#2563eb", fontSize: "24px" }}>
                  description
                </span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                    Pratinjau Proposal: {previewProposalProject.projectName}
                  </h3>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>
                    Klien: {previewProposalProject.clientName || "-"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                {/* Download / Cetak PDF Button */}
                <button
                  className={styles.btnEmerald}
                  onClick={() => {
                    const iframe = document.getElementById("proposalIframe") as HTMLIFrameElement;
                    if (iframe && iframe.contentWindow) {
                      iframe.contentWindow.print();
                    } else {
                      window.open(`/proposal-paper/${previewProposalProject.id}?autoPrint=true`, "_blank");
                    }
                  }}
                  title="Cetak atau Simpan sebagai PDF"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>download</span>
                  Download PDF
                </button>

                <button 
                  className={styles.closeBtn} 
                  onClick={() => setPreviewProposalProject(null)}
                  title="Tutup Pratinjau"
                >
                  ✕
                </button>
              </div>
            </div>

            <div style={{ flex: 1, padding: "0", background: "#f1f5f9", position: "relative", overflow: "hidden" }}>
              <iframe 
                id="proposalIframe"
                src={`/proposal-paper/${previewProposalProject.id}`}
                style={{ width: "100%", height: "100%", border: "none" }}
                title={`Proposal ${previewProposalProject.projectName}`}
              />
            </div>

            <div className={styles.modalFooter} style={{ padding: "12px 20px" }}>
              <span style={{ fontSize: "12px", color: "#64748b", marginRight: "auto" }}>
                💡 Klik <strong>Download PDF</strong> untuk menyimpan dokumen ke komputer.
              </span>
              <button className={styles.btnSecondary} onClick={() => setPreviewProposalProject(null)}>
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Aplikasi & Layanan */}
      {editingProject && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>Edit Aplikasi: {editingProject.projectName}</h3>
              <button className={styles.closeBtn} onClick={() => setEditingProject(null)}>✕</button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className={styles.modalBody}>
                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Nama Aplikasi *</label>
                  <input 
                    type="text" 
                    className={styles.formInput} 
                    value={editForm.projectName}
                    onChange={e => setEditForm({ ...editForm, projectName: e.target.value })}
                    required
                  />
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Jenis Layanan / Jasa</label>
                    <select
                      className={styles.formInput}
                      value={editForm.serviceCategory}
                      onChange={e => setEditForm({ ...editForm, serviceCategory: e.target.value })}
                    >
                      <option value="Jasa Rilis Aplikasi">🚀 Jasa Rilis Aplikasi (Play Store / App Store)</option>
                      <option value="Update Aplikasi">🔄 Update Aplikasi (Versi & Perbaikan)</option>
                      <option value="Jasa Pembuatan Akun">👤 Jasa Pembuatan Akun (Console / Dev)</option>
                    </select>
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Status Rilis Aplikasi</label>
                    <select 
                      className={styles.formInput}
                      value={editForm.appStatus}
                      onChange={e => setEditForm({ ...editForm, appStatus: e.target.value as any })}
                    >
                      <option value="active">Aktif (Live di Store)</option>
                      <option value="inactive">Non-Aktif</option>
                    </select>
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Nama Klien (Penitip Aplikasi) *
                    </label>
                    <input 
                      type="text" 
                      className={styles.formInput} 
                      placeholder="Contoh: Haikal Zaky, Pak Maryo"
                      value={editForm.clientName}
                      onChange={e => setEditForm({ ...editForm, clientName: e.target.value })}
                      required
                    />
                    <small style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", display: "block" }}>
                      Nama klien / pemilik yang menitipkan rilis aplikasi
                    </small>
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>
                      Nomor WhatsApp / HP Penitip *
                    </label>
                    <input 
                      type="text" 
                      className={styles.formInput} 
                      placeholder="Contoh: 085777131017"
                      value={editForm.phone}
                      onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                    />
                    <small style={{ fontSize: "11px", color: "#64748b", marginTop: "3px", display: "block" }}>
                      Nomor kontak si penitip (bukan nomor Anda)
                    </small>
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tanggal Upload</label>
                    <input 
                      type="date" 
                      className={styles.formInput} 
                      value={editForm.uploadDate}
                      onChange={e => setEditForm({ ...editForm, uploadDate: e.target.value })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tanggal Release</label>
                    <input 
                      type="date" 
                      className={styles.formInput} 
                      value={editForm.releaseDate}
                      onChange={e => setEditForm({ ...editForm, releaseDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Total Biaya (Rp)</label>
                    <input 
                      type="number" 
                      className={styles.formInput} 
                      value={editForm.totalCost}
                      onChange={e => setEditForm({ ...editForm, totalCost: Number(e.target.value) })}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Down Payment / DP (Rp)</label>
                    <input 
                      type="number" 
                      className={styles.formInput} 
                      value={editForm.downPayment}
                      onChange={e => setEditForm({ ...editForm, downPayment: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}>Status Pembayaran</label>
                  <select 
                    className={styles.formInput}
                    value={editForm.paymentStatus}
                    onChange={e => setEditForm({ ...editForm, paymentStatus: e.target.value as any })}
                  >
                    <option value="Lunas">LUNAS</option>
                    <option value="DP">DP</option>
                    <option value="Belum Bayar">BELUM BAYAR</option>
                    <option value="Batal">BATAL</option>
                  </select>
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
                  {editForm.invoiceUrl && (
                    <span style={{ fontSize: "12px", color: "#16a34a", fontWeight: 600 }}>✓ File invoice terlampir</span>
                  )}
                </div>
              </div>
              <div className={styles.modalFooter}>
                <button type="button" className={styles.btnSecondary} onClick={() => setEditingProject(null)}>
                  Batal
                </button>
                <button type="submit" className={styles.btnPrimary}>
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Tagihan Perpanjangan Tahunan per Aplikasi */}
      {showRenewalModal && activeRenewalProject && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <div className={styles.modalHeader}>
              <h3>📅 Tagihan Perpanjangan: {activeRenewalProject.projectName}</h3>
              <button className={styles.closeBtn} onClick={() => setShowRenewalModal(false)}>✕</button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
                Tagihan tahunan otomatis terisi nominal standarnya dan jatuh tempo pada bulan yang sama dengan rilis tahun sebelumnya.
              </p>

              {/* Form Tambah Tahun Baru */}
              <div style={{ background: "#f8fafc", padding: "16px", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: "12px" }}>
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700 }}>+ Tambah Tahun Tagihan</h4>
                <div className={styles.formGrid2}>
                  <div className={styles.formGroup}>
                    <label className={styles.formLabel}>Tahun (misal: 2027, 2028)</label>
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
                  <label className={styles.formLabel}>Jadwal / Catatan</label>
                  <input 
                    type="text" 
                    className={styles.formInput}
                    placeholder="Contoh: Perpanjangan akun developer & server"
                    value={renewalForm.notes}
                    onChange={e => setRenewalForm({ ...renewalForm, notes: e.target.value })}
                  />
                </div>
                <button type="button" className={styles.btnPrimary} onClick={() => handleAddRenewal()} style={{ alignSelf: "flex-end" }}>
                  Tambahkan Tahun
                </button>
              </div>

              {/* Daftar Riwayat Perpanjangan */}
              <h4 style={{ margin: "8px 0 0 0", fontSize: "14px", fontWeight: 700 }}>Daftar Perpanjangan Tercatat:</h4>
              {(!activeRenewalProject.annualRenewals || activeRenewalProject.annualRenewals.length === 0) ? (
                <div style={{ textAlign: "center", padding: "20px", color: "#94a3b8", fontSize: "13px" }}>
                  Belum ada perpanjangan tersimpan. Tagihan awal otomatis terisi di atas.
                </div>
              ) : (
                activeRenewalProject.annualRenewals.map((item, idx) => (
                  <div key={idx} style={{ background: "white", padding: "12px 14px", borderRadius: "8px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>Tahun {item.year}</div>
                      <div style={{ color: "#2563eb", fontWeight: 700 }}>{formatRupiah(item.amount)}</div>
                      {item.notes && <div style={{ fontSize: "12px", color: "#64748b" }}>{item.notes}</div>}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button 
                        onClick={() => handleToggleRenewalPaid(activeRenewalProject, idx)}
                        className={item.isPaid ? styles.badgeLunas : styles.badgeBelumBayar}
                        style={{ fontSize: "12px", padding: "4px 10px", cursor: "pointer" }}
                      >
                        {item.isPaid ? "✓ Lunas" : "Belum Bayar"}
                      </button>
                      <button 
                        className={`${styles.iconBtn} ${styles.iconBtnDelete}`} 
                        onClick={() => handleDeleteRenewal(activeRenewalProject, idx)}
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

      {/* MODAL 4: Konfirmasi Pencairan & Bagi Hasil */}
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

              <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "12px" }}>
                  {selectedProjectsData.map(p => (
                    <span key={p.id} style={{ background: "white", border: "1px solid #cbd5e1", padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700 }}>
                      {p.projectName}
                    </span>
                  ))}
                </div>
                <div className={styles.shareSplitRow}>
                  <span>Total Dana Dicairkan:</span>
                  <span style={{ fontWeight: 700, fontSize: "16px" }}>{formatRupiah(payoutSummary.total)}</span>
                </div>
                <div className={styles.shareSplitRow}>
                  <span style={{ color: "#2563eb", fontWeight: 600 }}>Hak Saya (60%):</span>
                  <span style={{ color: "#2563eb", fontWeight: 700, fontSize: "16px" }}>{formatRupiah(payoutSummary.myShare)}</span>
                </div>
                <div className={styles.shareSplitRow} style={{ borderTop: "none" }}>
                  <span style={{ color: "#64748b" }}>Hak Tim/Partner (40%):</span>
                  <span style={{ color: "#64748b", fontWeight: 600, fontSize: "15px" }}>{formatRupiah(payoutSummary.partnerShare)}</span>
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
                  placeholder="Contoh: Transfer bagi hasil batch rilis Q4"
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

      {/* MODAL 5: Preview Invoice Attachment */}
      {activeInvoiceUrl && (
        <div className={styles.modalOverlay} onClick={() => setActiveInvoiceUrl(null)}>
          <div className={styles.modalContent} style={{ maxWidth: "800px" }} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Dokumen Invoice / Bukti Bayar</h3>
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
