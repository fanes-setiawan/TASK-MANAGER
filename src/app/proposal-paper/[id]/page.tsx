"use client";

import React, { useState, useEffect, Suspense } from "react";
import styles from "./paper.module.css";
import { useParams, useSearchParams } from "next/navigation";
import { getProjectById, ProjectData } from "@/lib/firebase/firestore";

function ProposalPaperContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const projectId = params?.id as string;
  const autoPrint = searchParams.get("autoPrint") === "true" || searchParams.get("print") === "true";

  const [projectData, setProjectData] = useState<ProjectData | null>(null);
  const [loading, setLoading] = useState(true);

  // Settings
  const [logoUrl, setLogoUrl] = useState("https://lh3.googleusercontent.com/aida-public/AB6AXuCAYxl62mvvaeKBMqiPv_xjWNJzn8AdapjWlfPMNMhCGQVzO059qxdGliakroZemwD6hYRC0dttMr5lZdIfj7k9a-qTbXWgM8KdeAi_HPZjuM0-eQIhd2LCgclnTHZqCjTLOQdKvuyx62Vhww9CZIBD1QxAY3QgquvRm-hx0wECm-OkzeQRKOFalfoO51bFxutpK-aZ6gGhvtmSgAF3cbb4GTeT7UHvko4nkpV_EqYaFg56Zajg8GWSHBTExXH8hmcpRiwZLX1YqVI");
  const [themeColor, setThemeColor] = useState("#0084ff");
  const [customProjectName, setCustomProjectName] = useState("");
  const [customClientName, setCustomClientName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [estimatedDuration, setEstimatedDuration] = useState("4 - 6 Minggu");
  const [notes, setNotes] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [watermarkText, setWatermarkText] = useState("DRAFT");
  const [watermarkOpacity, setWatermarkOpacity] = useState(8);
  const [showPageNumbers, setShowPageNumbers] = useState(false);

  useEffect(() => {
    if (!projectId) return;

    getProjectById(projectId).then(async (data) => {
      let finalData = data;
      if (data && !data.clientLogoUrl && data.clientName) {
        try {
          const { collection, query, where, getDocs, limit } = await import("firebase/firestore");
          const { db } = await import("@/lib/firebase/client");
          const q = query(collection(db, "clients"), where("name", "==", data.clientName), limit(1));
          const snapshot = await getDocs(q);
          if (!snapshot.empty) {
            const clientData = snapshot.docs[0].data();
            if (clientData.logoUrl) {
              finalData = { ...data, clientLogoUrl: clientData.logoUrl };
            }
          }
        } catch (e) {
          console.error("Failed to fetch fallback client logo", e);
        }
      }

      setProjectData(finalData);

      if (finalData) {
        setCustomProjectName(finalData.projectName || "Proyek Aplikasi");
        setCustomClientName(finalData.clientName || finalData.documentSettings?.customClientName || finalData.company || "");

        if (finalData.notes) setNotes(finalData.notes);

        if (finalData.documentSettings) {
          const ds = finalData.documentSettings;
          if (ds.logoUrl) setLogoUrl(ds.logoUrl);
          if (ds.themeColor && ds.themeColor !== "#000000") setThemeColor(ds.themeColor);
          if (ds.customProjectName) setCustomProjectName(ds.customProjectName);
          if (!finalData.clientName && ds.customClientName) setCustomClientName(ds.customClientName);
          if (ds.projectDescription) setProjectDescription(ds.projectDescription);
          if (ds.estimatedDuration) setEstimatedDuration(ds.estimatedDuration);
          if (ds.notes) setNotes(ds.notes);
          if (ds.isDraft !== undefined) setIsDraft(ds.isDraft);
          if (ds.watermarkText) setWatermarkText(ds.watermarkText);
          if (ds.watermarkOpacity !== undefined) setWatermarkOpacity(ds.watermarkOpacity);
          if (ds.showPageNumbers !== undefined) setShowPageNumbers(ds.showPageNumbers);
        } else {
          // Duration fallback from upload/release dates
          if (finalData.uploadDate && finalData.releaseDate) {
            setEstimatedDuration(`${finalData.uploadDate} - ${finalData.releaseDate}`);
          }
          if (finalData.notes) {
            setProjectDescription(finalData.notes);
          } else {
            setProjectDescription(`Build & Release ${finalData.projectName || 'Aplikasi'}`);
          }
        }
      }

      setLoading(false);
    });
  }, [projectId]);

  useEffect(() => {
    if (!loading && autoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [loading, autoPrint]);

  const getItemCost = (item: any, rate: number) => {
    const fixed = item?.price ?? item?.cost ?? item?.fixedPrice ?? item?.fixed_price;
    if (fixed !== undefined && fixed !== null && fixed !== "") {
      return Number(fixed) || 0;
    }
    return (item?.points || 0) * rate;
  };

  const formatCurrency = (val: number, currency = "IDR (Rp)") => {
    return currency.includes("Rp") || currency.includes("IDR")
      ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(val)
      : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  // Parse modules from configJson or build fallback module
  let modules: any[] = [];
  let totalCost = 0;

  if (projectData && projectData.configJson) {
    try {
      const parsed = JSON.parse(projectData.configJson);
      if (Array.isArray(parsed.modules) && parsed.modules.length > 0) {
        modules = parsed.modules;
        let calculatedPoints = 0;
        let calculatedFixedCost = 0;
        const rate = projectData.ratePerPoint || 0;

        modules.forEach((mod: any) => {
          const modFixed = mod.price ?? mod.cost ?? mod.fixedPrice ?? mod.fixed_price;
          if (modFixed !== undefined && modFixed !== null && modFixed !== "") {
            calculatedFixedCost += Number(modFixed) || 0;
          } else if (mod.subtasks && Array.isArray(mod.subtasks)) {
            mod.subtasks.forEach((sub: any) => {
              const fixed = sub.price ?? sub.cost ?? sub.fixedPrice ?? sub.fixed_price;
              if (fixed !== undefined && fixed !== null && fixed !== "") {
                calculatedFixedCost += Number(fixed) || 0;
              } else {
                calculatedPoints += (sub.points || 0);
              }
            });
          } else {
            calculatedPoints += (mod.points || 0);
          }
        });
        totalCost = (calculatedPoints * rate) + calculatedFixedCost;
      }
    } catch (e) {
      console.error("Failed to parse configJson");
    }
  }

  // Fallback for projects without configJson or empty modules
  if (modules.length === 0 && projectData) {
    const cost = projectData.totalCost || 0;
    const dp = projectData.downPayment || 0;
    const remaining = Math.max(0, cost - dp);
    totalCost = cost;

    const subtasks = [];
    if (dp > 0) {
      subtasks.push({
        name: "Uang Muka (DP)",
        description: "Tagihan pembayaran tahap awal jasa rilis aplikasi",
        price: dp
      });
      if (remaining > 0) {
        subtasks.push({
          name: "Pelunasan",
          description: "Tagihan pelunasan setelah aplikasi resmi rilis/live di Google Play Store",
          price: remaining
        });
      }
    } else {
      subtasks.push({
        name: projectData.serviceCategory || "Jasa Pembuatan & Rilis Aplikasi",
        description: projectData.notes || "Layanan penuh penerbitan dan pemeliharaan aplikasi",
        price: cost
      });
    }

    modules = [
      {
        name: projectData.serviceCategory || "Jasa Rilis Google Play Store",
        price: cost,
        subtasks
      }
    ];
  }

  // Flatten modules and subtasks into rows for pagination
  const flatRows: any[] = [];
  let globalModIdx = 0;

  modules.forEach((mod: any) => {
    let modCost = 0;
    const rate = projectData?.ratePerPoint || 0;
    const modFixed = mod.price ?? mod.cost ?? mod.fixedPrice ?? mod.fixed_price;

    if (modFixed !== undefined && modFixed !== null && modFixed !== "") {
      modCost = Number(modFixed) || 0;
    } else if (mod.subtasks && Array.isArray(mod.subtasks)) {
      modCost = mod.subtasks.reduce((acc: number, sub: any) => acc + getItemCost(sub, rate), 0);
    } else {
      modCost = getItemCost(mod, rate);
    }

    flatRows.push({
      type: 'module',
      data: mod,
      globalModIdx,
      modCost
    });

    if (mod.subtasks && Array.isArray(mod.subtasks)) {
      mod.subtasks.forEach((sub: any, subIdx: number) => {
        flatRows.push({
          type: 'subtask',
          data: sub,
          globalModIdx,
          subIdx,
          isLastSubtask: subIdx === mod.subtasks.length - 1
        });
      });
    }

    globalModIdx++;
  });

  // Chunking logic for Pagination (A4 limits)
  const HEADER_HEIGHT = 380;
  const FOOTER_HEIGHT = 220;
  const PAGE_HEIGHT_LIMIT = 1100;
  const NEW_PAGE_HEADER_HEIGHT = 80;

  const rawPages: any[] = [];
  let currentPage: any = { items: [], hasHeader: true, heightUsed: HEADER_HEIGHT, isLast: false };
  rawPages.push(currentPage);

  flatRows.forEach((row) => {
    let rowHeight = 32;
    if (row.type === 'module') {
      rowHeight = (row.data.name && row.data.name.length > 40) ? 48 : 36;
    } else {
      const nameLen = row.data.name ? row.data.name.length : 0;
      const descLen = (row.data.description || row.data.desc || row.data.deskripsi || "").length;
      if (descLen > 150) rowHeight = 70;
      else if (descLen > 100) rowHeight = 55;
      else if (nameLen > 40 || descLen > 60) rowHeight = 45;
      else if (nameLen > 20 || descLen > 30) rowHeight = 38;
      else rowHeight = 32;
    }

    if (currentPage.heightUsed + rowHeight > PAGE_HEIGHT_LIMIT) {
      currentPage = { items: [], hasHeader: false, heightUsed: NEW_PAGE_HEADER_HEIGHT, isLast: false };
      rawPages.push(currentPage);
    }
    currentPage.items.push(row);
    currentPage.heightUsed += rowHeight;
  });

  if (flatRows.length <= 6 || currentPage.heightUsed + FOOTER_HEIGHT <= PAGE_HEIGHT_LIMIT) {
    currentPage.isLast = true;
  } else {
    rawPages.push({ items: [], hasHeader: false, heightUsed: FOOTER_HEIGHT, isLast: true });
  }

  const pages = rawPages.filter((p, idx) => {
    if (p.items && p.items.length > 0) return true;
    if (p.isLast && idx > 0) return true;
    if (idx === 0) return true;
    return false;
  });

  if (pages.length > 0) {
    pages[pages.length - 1].isLast = true;
  }

  if (loading) {
    return (
      <div className={styles.paperContainer} style={{ justifyContent: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, color: "#64748b" }}>
          <span className="material-symbols-outlined" style={{ animation: "spin 1s linear infinite", fontSize: 36, color: "#2563eb" }}>refresh</span>
          <span style={{ fontSize: 14 }}>Memuat dokumen proposal...</span>
        </div>
      </div>
    );
  }

  if (!projectData) {
    return (
      <div className={styles.paperContainer} style={{ justifyContent: "center" }}>
        <div style={{ textAlign: "center", color: "#64748b", background: "white", padding: 32, borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
          <span className="material-symbols-outlined" style={{ fontSize: 48, color: "#ef4444", marginBottom: 8 }}>error</span>
          <h3 style={{ margin: "0 0 8px 0", color: "#0f172a" }}>Dokumen Tidak Ditemukan</h3>
          <p style={{ margin: 0, fontSize: 14 }}>Proyek tidak ditemukan atau telah dihapus.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.paperContainer}>
      {pages.map((page, pageIdx) => (
        <div key={pageIdx} className={styles.pdfPage}>
          {/* Watermark if draft */}
          {isDraft && watermarkText && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 50, overflow: 'hidden' }}>
              <div style={{ transform: 'rotate(-45deg)', fontSize: 120, fontWeight: 900, color: `rgba(0,0,0,${watermarkOpacity / 100})`, letterSpacing: 20, whiteSpace: 'nowrap' }}>
                {watermarkText}
              </div>
            </div>
          )}

          {/* Accent Color Left Bar */}
          <div className={styles.pdfAccent} style={{ backgroundColor: themeColor }}></div>

          <div className={styles.pdfContent}>
            {page.hasHeader && (
              <>
                {/* Header Row */}
                <div className={styles.pdfHeaderRow}>
                  <div className={styles.pdfLogoBox}>
                    <img 
                      src={logoUrl} 
                      alt="Logo" 
                      style={{ maxHeight: 42, maxWidth: 180, objectFit: 'contain' }} 
                      onError={(e) => (e.currentTarget.style.display = 'none')} 
                    />
                  </div>
                  <div className={styles.pdfMetaBox}>
                    <div className={styles.pdfMetaItem}>
                      <div className={styles.pdfMetaValue}>
                        {new Date().toLocaleString('id-ID', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\./g, ':')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Info Grid */}
                <div className={styles.pdfInfoGrid}>
                  {/* Left Column: Client / Penitip */}
                  <div className={styles.pdfInfoCol}>
                    <h4 style={{ color: themeColor }}>
                      {projectData.clientLogoUrl ? (
                        <img src={projectData.clientLogoUrl} alt="Logo Klien" style={{ maxHeight: 22, maxWidth: 70, objectFit: 'contain' }} />
                      ) : (
                        <span className="material-symbols-outlined" style={{ color: themeColor }}>person</span>
                      )}
                      INFORMASI KLIEN / PENITIP
                    </h4>

                    <div className={styles.pdfInfoRow} style={{ fontWeight: 700, color: "#0f172a", fontSize: "14px" }}>
                      <span className="material-symbols-outlined">badge</span>
                      {customClientName || projectData.clientName || "-"}
                    </div>

                    {projectData.phone && (
                      <div className={styles.pdfInfoRow}>
                        <span className="material-symbols-outlined">call</span>
                        <span>WhatsApp: <strong>{projectData.phone}</strong></span>
                      </div>
                    )}

                    {projectData.company && projectData.company !== "FANMOB" && projectData.company !== customClientName && (
                      <div className={styles.pdfInfoRow}>
                        <span className="material-symbols-outlined">business</span>
                        {projectData.company}
                      </div>
                    )}

                    {projectData.email && (
                      <div className={styles.pdfInfoRow}>
                        <span className="material-symbols-outlined">mail</span>
                        {projectData.email}
                      </div>
                    )}

                    {projectData.address && (
                      <div className={styles.pdfInfoRow}>
                        <span className="material-symbols-outlined">location_on</span>
                        {projectData.address}
                      </div>
                    )}

                    {projectData.serviceCategory && (
                      <div className={styles.pdfInfoRow} style={{ fontWeight: 600, color: "#2563eb", marginTop: "4px" }}>
                        <span className="material-symbols-outlined">design_services</span>
                        {projectData.serviceCategory}
                      </div>
                    )}
                  </div>

                  {/* Right Column: Project Info */}
                  <div className={styles.pdfInfoCol}>
                    <h4 style={{ color: themeColor }}>
                      <span className="material-symbols-outlined" style={{ color: themeColor }}>folder_open</span>
                      PROJECT INFORMATION
                    </h4>
                    <h5>{customProjectName}</h5>
                    <p style={{ margin: "6px 0 0 0", color: "#64748b", fontSize: 13, lineHeight: 1.5 }}>
                      {projectDescription || `Pembuatan dan publikasi ${customProjectName} responsif serta siap rilis di Google Play Store.`}
                    </p>
                    <div style={{ marginTop: 14, fontSize: 13, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 16, color: themeColor }}>schedule</span>
                      <span>Estimated Duration: <strong>{estimatedDuration}</strong></span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Table Area */}
            {page.items.length > 0 && (
              <div className={styles.pdfTableArea} style={{ marginTop: page.hasHeader ? 0 : 20 }}>
                <table className={styles.pdfTable}>
                  <thead style={{ backgroundColor: themeColor }}>
                    <tr>
                      <th style={{ width: '7%' }}>No.</th>
                      <th style={{ width: '33%' }}>Item / Task</th>
                      <th style={{ width: '40%' }}>Deskripsi</th>
                      <th style={{ width: '20%', textAlign: 'right' }}>Harga</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((row: any, i: number) => {
                      if (row.type === 'module') {
                        const mod = row.data;
                        return (
                          <tr key={`mod-${row.globalModIdx}-${i}`} className={styles.modRow}>
                            <td>
                              <div className={styles.modIndex} style={{ color: themeColor, backgroundColor: `${themeColor}18` }}>
                                {row.globalModIdx + 1}
                              </div>
                            </td>
                            <td colSpan={2} className={styles.modTitle}>{mod.name}</td>
                            <td className={styles.modTotal} style={{ color: themeColor }}>
                              {formatCurrency(row.modCost, projectData?.currency)}
                            </td>
                          </tr>
                        );
                      } else {
                        const sub = row.data;
                        const subCost = getItemCost(sub, projectData?.ratePerPoint || 0);
                        return (
                          <tr key={`sub-${row.globalModIdx}-${row.subIdx}-${i}`} className={styles.subRow}>
                            <td></td>
                            <td>
                              <div className={styles.subTaskWrapper}>
                                <div className={`${styles.treeLine} ${row.isLastSubtask ? styles.treeLineLast : ''} ${i === 0 ? styles.treeLineFirstOnPage : ''}`}></div>
                                <div className={styles.subIndex}>{row.globalModIdx + 1}.{row.subIdx + 1}</div>
                                <span className={styles.subName}>{sub.name}</span>
                              </div>
                            </td>
                            <td className={styles.subDesc}>{sub.description || sub.desc || sub.deskripsi || '-'}</td>
                            <td className={styles.subPrice}>{formatCurrency(subCost, projectData?.currency)}</td>
                          </tr>
                        );
                      }
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Last Page Summary and Footer */}
            {page.isLast && (
              <div style={{ marginTop: 'auto', paddingTop: 20 }}>
                {/* Notes Section */}
                {notes && (
                  <div style={{ marginBottom: 18, padding: '14px 16px', backgroundColor: '#f8fafc', borderRadius: 8, fontSize: 13, color: '#475569', border: '1px solid #e2e8f0' }}>
                    <h5 style={{ color: themeColor, margin: '0 0 6px 0', fontSize: 13.5, fontWeight: 700 }}>Catatan</h5>
                    <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{notes}</div>
                  </div>
                )}

                {/* Summary Section */}
                <div className={styles.pdfSummaryArea}>
                  <div className={styles.pdfSummaryIcon}>
                    <span className="material-symbols-outlined" style={{ color: themeColor, fontSize: 30 }}>calculate</span>
                    <span style={{ color: themeColor, fontWeight: 700, fontSize: 12.5 }}>Ringkasan Biaya</span>
                  </div>
                  <div className={styles.pdfSummaryTotals}>
                    <div className={styles.pdfSummaryRow}>
                      <span>Subtotal</span>
                      <span>{formatCurrency(totalCost, projectData?.currency)}</span>
                    </div>
                    <div className={styles.pdfSummaryRowTotal}>
                      <span style={{ color: themeColor }}>Total Biaya</span>
                      <span className={styles.pdfGrandTotal} style={{ color: themeColor }}>
                        {formatCurrency(totalCost, projectData?.currency)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Banner */}
                <div className={styles.pdfBanner} style={{ backgroundColor: themeColor }}>
                  <div className={styles.pdfBannerCenter}>
                    <div><span className="material-symbols-outlined">language</span> task-manager.fanes.online</div>
                    <div><span className="material-symbols-outlined">mail</span> fanessetiawan.1401@gmail.com</div>
                    <div><span className="material-symbols-outlined">call</span> +62 882 2540 9824</div>
                  </div>
                  <div className={styles.pdfBannerRight}>
                    {logoUrl ? (
                      <img src={logoUrl} style={{ maxHeight: 28, maxWidth: 100, objectFit: 'contain', opacity: 0.95, filter: 'brightness(0) invert(1)' }} alt="Logo" />
                    ) : (
                      <span className="material-symbols-outlined" style={{ fontSize: 24, opacity: 0.9 }}>assignment_turned_in</span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {showPageNumbers && (
            <div style={{ position: 'absolute', bottom: 12, right: 20, fontSize: 11, color: '#94a3b8' }}>
              {pageIdx + 1} / {pages.length}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function ProposalPaperPage() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9" }}>
        <span className="material-symbols-outlined" style={{ animation: "spin 1s linear infinite", fontSize: 32, color: "#2563eb" }}>refresh</span>
      </div>
    }>
      <ProposalPaperContent />
    </Suspense>
  );
}

