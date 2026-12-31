import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import * as pdfjsLib from "pdfjs-dist";
import { API_URL, api, clearSession, getToken, getUser, saveSession } from "./api";
import "./styles.css";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const blockTypes = ["heading", "text", "link", "contact", "image", "registration", "form"];
const formFieldTypes = ["short_text", "long_text", "email", "phone", "number", "date", "dropdown", "checkbox"];

function fieldNameFromLabel(label, index) {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
  return `${/^[a-z]/.test(slug) ? slug : `field_${index + 1}_${slug}`}`.slice(0, 40);
}

function uniqueFieldName(label, index, fields) {
  const base = fieldNameFromLabel(label, index);
  let candidate = base;
  let suffix = 2;
  while (fields.some(field => field.name === candidate)) {
    const tail = `_${suffix++}`;
    candidate = `${base.slice(0, 40 - tail.length)}${tail}`;
  }
  return candidate;
}

function downloadUrl(url) {
  const downloadable = new URL(url);
  downloadable.searchParams.set("download", "1");
  return downloadable.href;
}

function Icon({ name }) {
  const icons = { grid:"⌘", plus:"+", qr:"▦", chart:"↗", logout:"↪", spark:"✦", link:"↗", lock:"◆" };
  return <span className="icon" aria-hidden="true">{icons[name] || ""}</span>;
}

function AppShell({ children }) {
  const user = getUser();
  const navigate = useNavigate();
  function logout() { clearSession(); navigate("/login"); }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/dashboard" className="brand"><span className="brand-mark">S</span><span>ScanSphere</span></NavLink>
        <nav>
          <NavLink to="/dashboard"><Icon name="grid" />Dashboard</NavLink>
          <NavLink to="/create"><Icon name="plus" />Create page</NavLink>
          <NavLink to="/qr-codes"><Icon name="qr" />QR Generator</NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="avatar">{user?.name?.[0]?.toUpperCase() || "U"}</div>
          <div><strong>{user?.name || "Owner"}</strong><span>{user?.email}</span></div>
          <button className="icon-button" onClick={logout} title="Log out"><Icon name="logout" /></button>
        </div>
      </aside>
      <main>{children}</main>
    </div>
  );
}

function Protected({ children }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

function AuthPage({ mode }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function submit(e) {
    e?.preventDefault();
    setBusy(true); setError("");
    try {
      const body = mode === "register" ? { name, email, password } : { email, password };
      const data = await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(body) });
      saveSession(data.token, data.user);
      navigate("/dashboard");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="brand large"><span className="brand-mark">S</span><span>ScanSphere</span></div>
        <div className="auth-copy"><p className="eyebrow">UNIFIED INFORMATION HUB</p><h1>{mode === "register" ? "Create your space." : "Welcome back."}</h1><p>Turn every QR scan into a secure, always-updated experience.</p></div>
      </div>
      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit}>
          <h2>{mode === "register" ? "Create account" : "Sign in"}</h2>
          {mode === "register" && <label>Full name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Aarav Sharma" required /></label>}
          <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com" required /></label>
          <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimum 6 characters" required /></label>
          {error && <div className="alert error">{error}</div>}
          <button className="button primary" disabled={busy}>{busy ? "Please wait..." : mode === "register" ? "Create account" : "Sign in"}</button>
          <p className="auth-switch">{mode === "register" ? "Already have an account?" : "New to ScanSphere?"} <a href={mode === "register" ? "/login" : "/register"}>{mode === "register" ? "Sign in" : "Create account"}</a></p>
        </form>
      </div>
    </div>
  );
}

function Dashboard() {
  const [pages, setPages] = useState([]);
  const [qrCodes, setQrCodes] = useState([]);
  const [error, setError] = useState("");
  const [qrError, setQrError] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    api("/api/pages/my").then(setPages).catch(e=>setError(e.message));
    api("/api/qr-codes")
      .then(rows => setQrCodes(rows.map(qrCode => ({ ...qrCode, url: getSavedQrUrl(qrCode) }))))
      .catch(e=>setQrError(e.message));
  }, []);

  async function deleteQrCode(id) {
    setQrError("");
    try {
      await api(`/api/qr-codes/${id}`, { method: "DELETE" });
      setQrCodes(current => current.filter(qrCode => qrCode._id !== id));
    } catch (e) { setQrError(e.message); }
  }

  return (
    <AppShell>
      <header className="topbar"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Pages</h1></div><div className="top-actions"><button className="button secondary" onClick={()=>navigate("/qr-codes")}><Icon name="qr"/>Create QR</button><button className="button primary" onClick={()=>navigate("/create")}><Icon name="plus"/>Create page</button></div></header>
      <section className="content">
        {error && <div className="alert error">{error}</div>}
        {!error && pages.length === 0 && qrCodes.length === 0 && <div className="empty-state"><div className="empty-icon"><Icon name="qr"/></div><h2>Create your first page</h2><p>Build an information hub, protect it with a password, and share it with one QR.</p><button className="button primary" onClick={()=>navigate("/create")}>Create a page</button></div>}
        <div className="page-grid">{pages.map(page => <PageCard key={page._id} page={page}/>)}</div>
        <section className="saved-qr-section">
          <div className="saved-qr-heading"><div><p className="eyebrow">YOUR LINKS AND DOCUMENTS</p><h2>Saved QR codes</h2></div><button className="button secondary" onClick={()=>navigate("/qr-codes")}><Icon name="qr"/>Create QR</button></div>
          {qrError && <div className="alert error">{qrError}</div>}
          {qrCodes.length ? <div className="qr-grid">{qrCodes.map(qrCode=><SavedQrCard key={qrCode._id} qrCode={qrCode} onDelete={deleteQrCode}/>)}</div> : !qrError && <p className="saved-qr-empty">QR codes you create for links or PDFs will appear here.</p>}
        </section>
      </section>
    </AppShell>
  );
}

function SavedQrCard({ qrCode, onDelete }) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrCode.url, { width: 320, margin: 1 })
      .then(data => { if (active) setSrc(data); })
      .catch(err => { if (active) setError(err.message || "Could not render this QR code."); });
    return () => { active = false; };
  }, [qrCode.url]);

  return <article className="qr-code-card">
    <div className="qr-code-image">{src ? <img src={src} alt={`QR for ${qrCode.title}`}/> : <span>{error || "Preparing QR..."}</span>}</div>
    <div className="qr-code-details">
      <span className="status">{qrCode.accessMode === "password" ? "Password protected" : "Public"} · {qrCode.type === "pdf" ? "PDF" : "Website"}</span>
      <h2>{qrCode.title}</h2>
      <p>{qrCode.url}</p>
      <div className="qr-code-actions">
        {src && <a className="button secondary" href={src} download={`scansphere-${qrCode._id}.png`}>Download QR</a>}
        <a className="button secondary" href={qrCode.url} target="_blank" rel="noreferrer">Open ↗</a>
        <button className="button secondary" onClick={()=>onDelete(qrCode._id)}>Remove</button>
      </div>
    </div>
  </article>;
}

function PageCard({ page }) {
  const navigate = useNavigate();
  const [src, setSrc] = useState("");
  const pageUrl = `${publicOrigin}/s/${page.publicId}`;
  useEffect(() => { QRCode.toDataURL(pageUrl, { width: 320, margin: 1 }).then(setSrc); }, [pageUrl]);
  return <article className="page-card">
    <div className="card-head"><span className={`status ${page.status}`}>{page.status}</span><button className="icon-button" onClick={()=>navigate(`/edit/${page._id}`)}>•••</button></div>
    <h2>{page.title}</h2><p>{page.description || "No description yet"}</p>
    <div className="card-actions"><button onClick={()=>navigate(`/edit/${page._id}`)}>Edit page</button>{page.blocks?.some(block=>["registration","form"].includes(block.type))&&<button onClick={()=>navigate(`/responses/${page._id}`)}>Responses</button>}<button onClick={()=>window.open(`/s/${page.publicId}`, "_blank")}>Open <span>↗</span></button></div>
    {page.status === "published" && src ? <div className="card-qr"><img src={src} alt={`QR for ${page.title}`}/><QrActions page={page} src={src}/></div> : <p className="qr-unavailable">Publish this page to activate its QR code.</p>}
  </article>;
}

function QrActions({ page, src }) {
  const [message, setMessage] = useState("");
  const filename = `scansphere-${page.publicId}.png`;

  function downloadQrImage() {
    const link = document.createElement("a");
    link.href = src;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function share() {
    setMessage("");
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("Could not prepare the QR image.");
      const image = new File([await response.blob()], filename, { type: "image/png" });
      if (!navigator.share || !navigator.canShare?.({ files: [image] })) {
        downloadQrImage();
        setMessage("QR photo downloaded. Share the PNG image from your Downloads or Gallery.");
        return;
      }
      await navigator.share({ title: page.title, files: [image] });
      setMessage("QR photo shared.");
    } catch (error) {
      if (error.name === "AbortError") return;
      downloadQrImage();
      setMessage("Could not open image sharing. QR photo downloaded so you can share the PNG.");
    }
  }

  return <div className="qr-actions"><a className="button secondary" href={src} download={filename}>Download QR</a><span className="qr-share-wrap"><button className="button secondary" onClick={share}>Share QR photo</button>{message && <span className="qr-share-message" role="status">{message}</span>}</span></div>;
}

function FormResponses() {
  const { id } = useParams();
  const [page, setPage] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    Promise.all([api(`/api/pages/${id}`), api(`/api/pages/${id}/submissions`)])
      .then(([pageData, responseData]) => {
        if (!active) return;
        setPage(pageData);
        setSubmissions(responseData.submissions);
        setTotal(responseData.total);
      })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  async function clearResponses() {
    if (!window.confirm("Delete all saved responses for this form?")) return;
    setBusy(true); setError("");
    try {
      await api(`/api/pages/${id}/submissions`, { method: "DELETE" });
      setSubmissions([]);
      setTotal(0);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const fieldsByName = new Map();
  for (const submission of [...submissions].reverse()) {
    const snapshot = submission.fields?.length
      ? submission.fields
      : [{ name: "name", label: "Full name" }, { name: "age", label: "Age" }];
    for (const field of snapshot) fieldsByName.set(field.name, field.label);
  }
  const responseFields = [...fieldsByName].map(([name, label]) => ({ name, label }));

  function downloadCsv() {
    const escapeCell = value => {
      const text = value === undefined || value === null ? "" : String(value);
      const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replace(/"/g, '""')}"`;
    };
    const csv = [
      ["Form", ...responseFields.map(field => field.label), "Submitted"].map(escapeCell).join(","),
      ...submissions.map(item => [
        item.formTitle || "Registration",
        ...responseFields.map(field => item.answers?.[field.name] ?? item[field.name] ?? ""),
        new Date(item.createdAt).toISOString()
      ].map(escapeCell).join(","))
    ].join("\r\n");
    const blobUrl = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `${(page?.title || "form-responses").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "form-responses"}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }

  return <AppShell>
    <header className="topbar"><div><p className="eyebrow">FORM RESPONSES</p><h1>{page?.title || "Form responses"}</h1></div><div className="top-actions"><button className="button secondary" onClick={()=>navigate("/dashboard")}>Back to Dashboard</button><button className="button secondary" onClick={downloadCsv} disabled={loading || submissions.length === 0}>Export CSV</button><button className="button primary" onClick={clearResponses} disabled={busy || total === 0}>Clear responses</button></div></header>
    <section className="content">
      {error && <div className="alert error">{error}</div>}
      <p className="qr-page-intro">Saved responses: {total}{total > submissions.length ? ` (showing latest ${submissions.length})` : ""}</p>
      {loading ? <div className="public-loader">Loading responses...</div> : submissions.length ? <div className="responses-table-wrap"><table className="responses-table"><thead><tr><th>Form</th>{responseFields.map(field=><th key={field.name}>{field.label}</th>)}<th>Submitted</th></tr></thead><tbody>{submissions.map(item=><tr key={item._id}><td>{item.formTitle||"Registration"}</td>{responseFields.map(field=><td key={field.name}>{String(item.answers?.[field.name] ?? item[field.name] ?? "")}</td>)}<td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div> : !error && <div className="empty-state"><h2>No responses yet</h2><p>Submitted form responses will appear here.</p></div>}
    </section>
  </AppShell>;
}

function QrGenerator() {
  const [mode, setMode] = useState("url");
  const [accessMode, setAccessMode] = useState("public");
  const [qrPassword, setQrPassword] = useState("");
  const [url, setUrl] = useState("");
  const [pdfPrompt, setPdfPrompt] = useState("");
  const [qrSrc, setQrSrc] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [pdfDownloadUrl, setPdfDownloadUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function hasValidPassword() {
    if (accessMode === "password" && (qrPassword.length < 6 || qrPassword.length > 72)) {
      setError("Set a scan password between 6 and 72 characters.");
      return false;
    }
    return true;
  }

  async function generateUrlQr(event) {
    event.preventDefault();
    setError(""); setMessage(""); setQrSrc(""); setFileName(""); setPdfDownloadUrl("");
    let parsed;
    try { parsed = new URL(url.trim()); }
    catch { setError("Enter a valid website URL, including https://."); return; }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      setError("Only http:// and https:// website links can be used.");
      return;
    }
    if (!hasValidPassword()) return;
    setBusy(true);
    try {
      const saved = await api("/api/qr-codes", {
        method: "POST",
        body: JSON.stringify({
          type: "url",
          title: parsed.hostname.slice(0, 120),
          destination: parsed.href,
          accessMode,
          password: accessMode === "password" ? qrPassword : undefined,
          publicOrigin
        })
      });
      const codeSrc = await QRCode.toDataURL(saved.url, { width: 420, margin: 2, errorCorrectionLevel: "H" });
      setTargetUrl(saved.url);
      setQrSrc(codeSrc);
      setMessage("QR saved to your Dashboard.");
    } catch (err) { setError(err.message || "Could not generate or save the QR code."); }
    finally { setBusy(false); }
  }

  async function uploadPdf(file) {
    if (!file) return;
    setError(""); setMessage(""); setQrSrc(""); setPdfDownloadUrl("");
    if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) {
      setError("Choose a PDF document.");
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setError("PDF files must be 7 MB or smaller.");
      return;
    }
    if (!hasValidPassword()) return;
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const data = await api("/api/files", {
        method: "POST",
        body: JSON.stringify({ file: btoa(binary) })
      });
      const pdfUrl = `${publicApiOrigin}${data.path}`;
      const saved = await api("/api/qr-codes", {
        method: "POST",
        body: JSON.stringify({
          type: "pdf",
          title: file.name.replace(/\.pdf$/i, "").slice(0, 120) || "Uploaded PDF",
          destination: pdfUrl,
          accessMode,
          password: accessMode === "password" ? qrPassword : undefined,
          publicOrigin,
          fileId: data.fileId
        })
      });
      const codeSrc = await QRCode.toDataURL(saved.url, { width: 420, margin: 2, errorCorrectionLevel: "H" });
      setTargetUrl(saved.url);
      setFileName(file.name);
      setPdfDownloadUrl(downloadUrl(saved.url));
      setQrSrc(codeSrc);
      setMessage("PDF uploaded and QR saved to your Dashboard.");
    } catch (err) { setError(err.message || "Could not upload this PDF."); }
    finally { setBusy(false); }
  }

  async function generatePdf(event) {
    event.preventDefault();
    setError(""); setMessage(""); setQrSrc(""); setFileName(""); setPdfDownloadUrl("");
    if (!hasValidPassword()) return;
    setBusy(true);
    try {
      const generated = await api("/api/ai/generate-pdf", {
        method:"POST",
        body:JSON.stringify({
          prompt:pdfPrompt,
          accessMode,
          password:accessMode==="password"?qrPassword:undefined,
          publicOrigin,
          publicApiOrigin
        })
      });
      const codeSrc = await QRCode.toDataURL(generated.qrCode.url, { width:420, margin:2, errorCorrectionLevel:"H" });
      setTargetUrl(generated.qrCode.url);
      setFileName(generated.qrCode.title);
      setPdfDownloadUrl(generated.downloadUrl);
      setQrSrc(codeSrc);
      setMessage("AI PDF created and its QR saved to your Dashboard.");
    } catch (err) { setError(err.message || "Could not generate the PDF."); }
    finally { setBusy(false); }
  }

  const downloadName = mode !== "url" ? "scansphere-document-qr.png" : "scansphere-link-qr.png";

  return <AppShell>
    <header className="topbar"><div><p className="eyebrow">SHARE WITH A SCAN</p><h1>QR Generator</h1></div></header>
    <section className="content qr-generator">
      <p className="qr-page-intro">Create a QR for a website, upload a PDF, or ask AI to write and generate a downloadable PDF.</p>
      <div className="generator-layout">
        <div className="generator-form">
          <div className="generator-tabs" role="tablist" aria-label="QR code content">
            <button type="button" className={mode === "url" ? "active" : ""} onClick={() => {setMode("url");setQrSrc("");setPdfDownloadUrl("");setError("");setMessage("");}}>Website link</button>
            <button type="button" className={mode === "pdf" ? "active" : ""} onClick={() => {setMode("pdf");setQrSrc("");setPdfDownloadUrl("");setError("");setMessage("");}}>Upload PDF</button>
            <button type="button" className={mode === "ai_pdf" ? "active" : ""} onClick={() => {setMode("ai_pdf");setQrSrc("");setPdfDownloadUrl("");setError("");setMessage("");}}>Create with AI</button>
          </div>
          {mode === "url" ? <form onSubmit={generateUrlQr}>
            <label>Website URL<input type="url" value={url} onChange={event=>{setUrl(event.target.value);setQrSrc("");setMessage("");}} placeholder="https://example.com" required /></label>
            <p className="generator-hint">Use the full deployed link, starting with https://.</p>
            <button className="button primary" type="submit" disabled={busy}>{busy ? "Saving QR..." : "Generate QR code"}</button>
          </form> : mode === "pdf" ? <div className="pdf-uploader">
            <p>Upload a PDF from this device. Scan opens its hosted copy.</p>
            <label className="upload"><input type="file" accept=".pdf,application/pdf" onChange={event=>uploadPdf(event.target.files?.[0])} disabled={busy}/><span>{busy ? "Uploading PDF..." : "Choose PDF (up to 7 MB)"}</span></label>
            <p className="generator-hint">The file is stored on this app's server so it can be opened from another device.</p>
          </div> : <form className="ai-pdf-form" onSubmit={generatePdf}>
            <label>What should the PDF contain?<textarea value={pdfPrompt} onChange={event=>{setPdfPrompt(event.target.value);setQrSrc("");setPdfDownloadUrl("");}} placeholder="Create a two-page Hindi guide for parents about preparing for a school science fair. Include a checklist and schedule." minLength="20" maxLength="5000" required/></label>
            <p className="generator-hint">Describe the audience, language, tone and facts to include. AI will make a clean PDF and a QR code.</p>
            <button className="button primary" type="submit" disabled={busy || pdfPrompt.trim().length<20}>{busy ? "Writing and creating PDF..." : "Create PDF and QR"}</button>
          </form>}
          <div className="qr-access-settings">
            <label>Access<select value={accessMode} onChange={event=>{setAccessMode(event.target.value);setError("");setMessage("");}} disabled={busy}><option value="public">Public</option><option value="password">Private (password protected)</option></select></label>
            {accessMode === "password" && <label>Scan password<input type="password" value={qrPassword} onChange={event=>setQrPassword(event.target.value)} minLength={6} maxLength={72} placeholder="At least 6 characters" disabled={busy} required/></label>}
            <p className="generator-hint">{accessMode === "public" ? "Anyone who scans the QR can open its destination." : "The scanner must enter this password before the link or PDF opens."}</p>
          </div>
          {error && <div className="alert error" role="alert">{error}</div>}
        </div>
        <div className="generator-result">
          {qrSrc ? <>
            <img className="generated-qr" src={qrSrc} alt="Generated QR code"/>
            <h2>{fileName || "Your QR code is ready"}</h2>
            <p className="generated-target">{targetUrl}</p>
            {message && <p className="generator-success" role="status">{message}</p>}
            <div className="qr-code-actions">
              <a className="button primary" href={qrSrc} download={downloadName}>Download QR PNG</a>
              {pdfDownloadUrl&&<a className="button secondary" href={pdfDownloadUrl} target="_blank" rel="noreferrer">Download PDF</a>}
              <a className="button secondary" href={targetUrl} target="_blank" rel="noreferrer">Open destination ↗</a>
            </div>
          </> : <div className="generator-placeholder"><div className="empty-icon"><Icon name="qr"/></div><h2>Your QR code appears here</h2><p>Choose a website link or upload a PDF to get started.</p></div>}
        </div>
      </div>
    </section>
  </AppShell>;
}

function PublicQrPage() {
  const { publicId } = useParams();
  const [qrCode, setQrCode] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/api/qr-codes/public/${publicId}`)
      .then(data => {
        setQrCode(data);
        if (!data.protected && data.url) {
          const destination = new URL(data.url);
          if (new URLSearchParams(window.location.search).get("download") === "1") {
            destination.searchParams.set("download", "1");
          }
          window.location.replace(destination.href);
        }
      })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [publicId]);

  async function unlock(event) {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      const data = await api(`/api/qr-codes/public/${publicId}/verify`, {
        method: "POST",
        body: JSON.stringify({ password })
      });
      const destination = new URL(data.url);
      if (new URLSearchParams(window.location.search).get("download") === "1") {
        destination.searchParams.set("download", "1");
      }
      window.location.assign(destination.href);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (loading) return <div className="public-loader">Loading...</div>;
  if (error && !qrCode) return <div className="public-page"><div className="public-card lock-card"><h1>Unavailable</h1><p>{error}</p></div></div>;
  return <div className="public-page"><form className="public-card lock-card" onSubmit={unlock}>
    <div className="lock-icon"><Icon name="lock"/></div>
    <h1>{qrCode?.title || "Private QR code"}</h1>
    <p>This QR destination is password protected.</p>
    <label>Password<input type="password" value={password} onChange={event=>setPassword(event.target.value)} required autoFocus/></label>
    {error && <div className="alert error">{error}</div>}
    <button className="button primary" disabled={busy}>{busy ? "Checking..." : "Unlock"}</button>
  </form></div>;
}

const blankPage = { title:"", description:"", blocks:[{ type:"heading", title:"", content:"", url:"" }], accessMode:"public", password:"", status:"draft", expiryAt:"", scanLimit:0 };
const publicOrigin = (import.meta.env.VITE_PUBLIC_URL || window.location.origin).replace(/\/+$/, "");
const publicApiOrigin = (() => {
  const publicHost = new URL(publicOrigin);
  const defaultApiUrl = import.meta.env.DEV ? `${publicHost.protocol}//${publicHost.hostname}:5000` : API_URL;
  const apiUrl = new URL(import.meta.env.VITE_API_URL || defaultApiUrl);
  if (
    ["localhost", "127.0.0.1"].includes(apiUrl.hostname) &&
    !["localhost", "127.0.0.1"].includes(publicHost.hostname)
  ) {
    apiUrl.hostname = publicHost.hostname;
  }
  return apiUrl.origin;
})();
function getSavedQrUrl(qrCode) {
  if (qrCode.accessMode === "password" && qrCode.publicId) {
    return new URL(`/q/${qrCode.publicId}`, publicOrigin).href;
  }
  if (qrCode.type === "pdf" && qrCode.fileId) {
    return new URL(`/api/files/${qrCode.fileId}`, publicApiOrigin).href;
  }
  const qrUrl = new URL(qrCode.url);
  if (!["localhost", "127.0.0.1"].includes(qrUrl.hostname)) return qrUrl.href;
  const publicUrl = new URL(qrCode.accessMode === "password" ? publicOrigin : publicApiOrigin);
  qrUrl.protocol = publicUrl.protocol;
  qrUrl.host = publicUrl.host;
  return qrUrl.href;
}

function Editor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(blankPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("content");
  const [aiPrompt, setAiPrompt] = useState("");
  const [extractText, setExtractText] = useState("");
  const [extractName, setExtractName] = useState("");

  useEffect(() => {
    if (id) api(`/api/pages/${id}`).then(p=>setDraft({...p, password:"", expiryAt:p.expiryAt ? p.expiryAt.slice(0,16) : ""})).catch(e=>setError(e.message));
  }, [id]);

  async function save(status = draft.status) {
    setBusy(true); setError("");
    try {
      if (draft.accessMode === "password" && !draft.password && !draft.hasPassword) {
        throw new Error("Set a password before publishing a protected page.");
      }
      const payload = { ...draft, status };
      const page = id ? await api(`/api/pages/${id}`, { method:"PUT", body:JSON.stringify(payload) }) : await api("/api/pages", { method:"POST", body:JSON.stringify(payload) });
      setDraft(p=>({...p, ...page, password:""}));
      if (!id) navigate(`/edit/${page._id}`, { replace:true });
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function generate() {
    setBusy(true); setError("");
    try {
      const data = await api("/api/ai/generate-page", { method:"POST", body:JSON.stringify({ prompt:aiPrompt }) });
      setDraft(p=>({...p, title:data.title || p.title, description:data.description || p.description, blocks:data.blocks || p.blocks}));
    } catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function extract(file) {
    if (!file) return;
    setExtractName(file.name); setBusy(true); setError("");
    try {
      let text = "";
      if (file.type === "application/pdf" || file.name.toLower?.().endsWith(".pdf")) {
        const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        for (let i=1;i<=pdf.numPages;i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map(item=>item.str).join(" ") + "\n";
        }
      } else {
        text = await file.text();
      }
      setExtractText(text);
      const data = await api("/api/ai/extract", { method:"POST", body:JSON.stringify({ text, title:file.name }) });
      setDraft(p=>({...p, title:data.title || p.title, description:data.description || p.description, blocks:data.blocks?.length ? data.blocks : p.blocks}));
    } catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }

  function updateBlock(index, key, value) { setDraft(p=>({...p, blocks:p.blocks.map((b,i)=>i===index?{...b,[key]:value}:b)})); }
  function changeBlockType(index, type) {
    setDraft(p=>({...p, blocks:p.blocks.map((block,i)=>{
      if (i !== index) return block;
      const updated = { ...block, type, ...(type === "image" ? { content: "" } : {}) };
      if (type === "form") {
        updated.fields = block.fields?.length ? block.fields : [
          { name: "full_name", label: "Full name", type: "short_text", required: true, options: [] }
        ];
      } else {
        delete updated.fields;
      }
      return updated;
    })}));
  }
  function updateFormField(blockIndex, fieldIndex, key, value) {
    setDraft(p=>({...p, blocks:p.blocks.map((block,i)=>i===blockIndex ? {
      ...block,
      fields: block.fields.map((field,index)=>index===fieldIndex ? {
        ...field,
        [key]:value,
        ...(key === "label" ? { name: uniqueFieldName(value, fieldIndex, block.fields.filter((_,otherIndex)=>otherIndex!==fieldIndex)) } : {})
      } : field)
    } : block)}));
  }
  function updateFormFieldType(blockIndex, fieldIndex, type) {
    setDraft(p=>({...p, blocks:p.blocks.map((block,i)=>i===blockIndex ? {
      ...block,
      fields: block.fields.map((field,index)=>index===fieldIndex ? {
        ...field,
        type,
        options: type === "dropdown" ? (field.options?.length >= 2 ? field.options : ["Option 1", "Option 2"]) : []
      } : field)
    } : block)}));
  }
  function addFormField(blockIndex) {
    setDraft(p=>({...p, blocks:p.blocks.map((block,i)=>i===blockIndex ? {
      ...block,
      fields:[...block.fields, { name:`field_${block.fields.length + 1}`, label:"New field", type:"short_text", required:false, options:[] }]
    } : block)}));
  }
  function removeFormField(blockIndex, fieldIndex) {
    setDraft(p=>({...p, blocks:p.blocks.map((block,i)=>i===blockIndex ? {
      ...block,
      fields:block.fields.filter((_,index)=>index!==fieldIndex)
    } : block)}));
  }
  function addBlock() { setDraft(p=>({...p, blocks:[...p.blocks,{type:"text",title:"",content:"",url:""}]})); }
  function removeBlock(index) { setDraft(p=>({...p, blocks:p.blocks.filter((_,i)=>i!==index)})); }
  function uploadBlockImage(index, file) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Choose a JPG, PNG, WEBP, or GIF image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Images must be 2 MB or smaller.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => updateBlock(index, "content", reader.result);
    reader.onerror = () => setError("Could not read this image. Please try another file.");
    reader.readAsDataURL(file);
  }

  return <AppShell>
    <header className="topbar editor-head">
      <div><p className="eyebrow">{id ? "EDIT PAGE" : "NEW PAGE"}</p><h1>{draft.title || "Untitled page"}</h1></div>
      <div className="top-actions"><button className="button secondary" onClick={()=>save("draft")} disabled={busy}>Save draft</button><button className="button primary" onClick={()=>save("published")} disabled={busy}>Publish</button></div>
    </header>
    <div className="editor-layout">
      <aside className="editor-tools">
        <div className="tabs"><button className={tab==="content"?"active":""} onClick={()=>setTab("content")}>Content</button><button className={tab==="ai"?"active":""} onClick={()=>setTab("ai")}><Icon name="spark"/> AI</button></div>
        {tab==="content" ? <div className="tool-panel">
          <label>Page title<input value={draft.title} onChange={e=>setDraft(p=>({...p,title:e.target.value}))} placeholder="College Hackathon 2027"/></label>
          <label>Description<textarea value={draft.description} onChange={e=>setDraft(p=>({...p,description:e.target.value}))} placeholder="A short introduction"/></label>
          <h3>Access</h3>
          <label>Mode<select value={draft.accessMode} onChange={e=>setDraft(p=>({...p,accessMode:e.target.value}))}><option value="public">Public</option><option value="password">Password protected</option></select></label>
          {draft.accessMode==="password"&&<label>Password<input type="password" value={draft.password} onChange={e=>setDraft(p=>({...p,password:e.target.value}))} placeholder={id?"Leave blank to keep current":"Set a password"} /></label>}
          <label>Status<select value={draft.status} onChange={e=>setDraft(p=>({...p,status:e.target.value}))}><option value="draft">Draft</option><option value="published">Published</option><option value="disabled">Disabled</option></select></label>
          <label>Expiry<input type="datetime-local" value={draft.expiryAt} onChange={e=>setDraft(p=>({...p,expiryAt:e.target.value}))}/></label>
          <label>Scan limit (0 = unlimited)<input type="number" min="0" value={draft.scanLimit} onChange={e=>setDraft(p=>({...p,scanLimit:Number(e.target.value)}))}/></label>
        </div> :
        <div className="tool-panel"><div className="ai-card"><h3><Icon name="spark"/> Generate with AI</h3><textarea value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} placeholder="Make a registration form with name, email and phone, or describe a page..."/></div><button className="button ai" onClick={generate} disabled={!aiPrompt||busy}>{busy ? "Generating..." : "Generate draft"}</button><p className="generator-hint">Ask for a page or a form in plain language. Review fields, then publish to receive responses.</p><div className="divider"/><div className="ai-card"><h3>Extract from document</h3><label className="upload"><input type="file" accept=".pdf,.txt,.md" onChange={e=>extract(e.target.files?.[0])}/><span>Choose PDF or text</span></label>{extractName&&<p className="file-name">{extractName}</p>}</div></div>}
      </aside>
      <section className="canvas"><div className="page-preview">
        <div className="preview-cover"><span className="preview-brand">ScanSphere</span></div>
        <h1>{draft.title || "Your page title"}</h1><p className="preview-description">{draft.description || "Add a description to introduce your page."}</p>
        <div className="blocks">{draft.blocks.map((block,index)=><div className="block" key={index}>
          <select aria-label="Block type" value={block.type} onChange={e=>changeBlockType(index,e.target.value)}>{blockTypes.map(t=><option key={t}>{t}</option>)}</select>
          <input value={block.title} onChange={e=>updateBlock(index,"title",e.target.value)} placeholder="Block title"/>
          {block.type==="link"&&<input value={block.url} onChange={e=>updateBlock(index,"url",e.target.value)} placeholder="https://..."/>}
          {block.type==="form" ? <div className="form-editor">
            {(block.fields||[]).map((field,fieldIndex)=><div className="form-field-editor" key={`${index}-${fieldIndex}`}>
              <div className="form-field-heading"><strong>Field {fieldIndex+1}</strong><button type="button" className="field-remove" onClick={()=>removeFormField(index,fieldIndex)} disabled={block.fields.length<=1}>Remove</button></div>
              <label>Question or label<input value={field.label} maxLength="80" onChange={e=>updateFormField(index,fieldIndex,"label",e.target.value)}/></label>
              <label>Answer type<select value={field.type} onChange={e=>updateFormFieldType(index,fieldIndex,e.target.value)}>{formFieldTypes.map(type=><option key={type} value={type}>{type.replace("_"," ")}</option>)}</select></label>
              {field.type==="dropdown"&&<label>Options (one per line)<textarea value={(field.options||[]).join("\n")} onChange={e=>updateFormField(index,fieldIndex,"options",e.target.value.split("\n").map(option=>option.trim()).filter(Boolean).slice(0,20))} placeholder={"Option 1\nOption 2"}/></label>}
              <label className="form-required"><input type="checkbox" checked={Boolean(field.required)} onChange={e=>updateFormField(index,fieldIndex,"required",e.target.checked)}/> Required</label>
            </div>)}
            <button type="button" className="add-form-field" onClick={()=>addFormField(index)} disabled={block.fields?.length>=20}>+ Add form field</button>
            <div className="form-preview-fields">{(block.fields||[]).map((field,fieldIndex)=><label key={fieldIndex}>{field.label||"Your answer"}{field.type==="long_text"?<textarea placeholder="Long answer" disabled/>:field.type==="dropdown"?<select disabled><option>Select an option</option>{field.options?.map(option=><option key={option}>{option}</option>)}</select>:field.type==="checkbox"?<input type="checkbox" disabled/>:<input type={field.type==="short_text"?"text":field.type==="phone"?"tel":field.type} placeholder="Your answer" disabled/>}</label>)}<button className="button primary" disabled>Submit</button></div>
          </div> : block.type==="registration" ? <div className="registration-preview"><input placeholder="Full name" disabled/><input type="number" placeholder="Age" disabled/><button className="button primary" disabled>Submit registration</button></div> : block.type==="image" ? <>
            <label className="image-upload">Choose image<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>uploadBlockImage(index,e.target.files?.[0])}/></label>
            {block.content&&<img className="block-image-preview" src={block.content} alt={block.title||"Uploaded preview"}/>}
            <input value={block.url} onChange={e=>updateBlock(index,"url",e.target.value)} placeholder="Or paste an image URL (https://...)"/>
          </> : <textarea value={block.content} onChange={e=>updateBlock(index,"content",e.target.value)} placeholder="Block content"/>}
          <button className="remove" onClick={()=>removeBlock(index)}>×</button>
        </div>)}</div>
        <button className="add-block" onClick={addBlock}>+ Add block</button>
      </div></section>
    </div>{error&&<div className="toast error">{error}</div>}
  </AppShell>;
}

function PublicPage() {
  const { publicId } = useParams();
  const [page, setPage] = useState(null);
  const [accessToken, setAccessToken] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(()=>{fetchPage();},[publicId]);
  async function fetchPage() {
    setLoading(true); setError(""); setAccessToken("");
    try { const data=await fetchPublic(); setPage(data); setAccessToken(data.accessToken || ""); }
    catch(e){ setError(e.message); }
    finally { setLoading(false); }
  }
  async function fetchPublic() {
    const r=await fetch(`${API_URL}/api/s/${publicId}`);
    const d=await r.json(); if(!r.ok) throw new Error(d.error||"Page unavailable"); return d;
  }
  async function unlock(e) {
    e?.preventDefault(); setError("");
    try {
      const r=await fetch(`${API_URL}/api/public/${publicId}/verify`,{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({password})});
      const d=await r.json(); if(!r.ok) throw new Error(d.error||"Could not unlock page"); setPage(d); setAccessToken(d.accessToken || "");
    } catch(e){setError(e.message);}
  }
  if(loading) return <div className="public-loader">Loading...</div>;
  if(error&&!page) return <div className="public-page"><div className="public-card"><h1>Unavailable</h1><p>{error}</p></div></div>;
  if(page?.protected) return <div className="public-page"><form className="public-card lock-card" onSubmit={unlock}><div className="lock-icon"><Icon name="lock"/></div><h1>{page.title}</h1><p>This page is password protected.</p><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<div className="alert error">{error}</div>}<button className="button primary">Unlock page</button></form></div>;
  return <div className="public-page"><article className="public-card"><div className="public-heading"><span className="preview-brand">ScanSphere</span></div><h1>{page.title}</h1>{page.description&&<p className="public-description">{page.description}</p>}<div className="public-blocks">{page.blocks?.map((b,i)=>b.type==="link"?<a className="public-block link" href={b.url||"#"} target="_blank" rel="noreferrer" key={i}>{b.title||"Open link"}<span>↗</span></a>:b.type==="image"?<figure className="public-block image-block" key={i}>{b.title&&<figcaption>{b.title}</figcaption>}{(b.content||b.url)&&<img src={b.content||b.url} alt={b.title||"Uploaded image"}/>}</figure>:["registration","form"].includes(b.type)?<DynamicForm key={i} block={b} formIndex={i} publicId={publicId} accessToken={accessToken}/>:<section className="public-block" key={i}>{b.title&&<h2>{b.title}</h2>}<p>{b.content}</p></section>)}</div></article></div>;
}

function DynamicForm({ block, formIndex, publicId, accessToken }) {
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const fields = block.type === "registration" ? [
    { name:"name", label:"Full name", type:"short_text", required:true },
    { name:"age", label:"Age", type:"number", required:true }
  ] : block.fields || [];

  async function submit(event) {
    event.preventDefault();
    setError(""); setBusy(true);
    const formData = new FormData(event.currentTarget);
    const answers = Object.fromEntries(fields.map(field => {
      if (field.type === "checkbox") return [field.name, formData.get(field.name) === "on"];
      const value = formData.get(field.name) || "";
      return [field.name, field.type === "number" && value !== "" ? Number(value) : value];
    }));
    try {
      await api(`/api/public/${publicId}/submissions`, {
        method: "POST",
        headers: accessToken ? { "X-Page-Access": accessToken } : {},
        body: JSON.stringify({ formIndex, answers })
      });
      setSubmitted(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <section className="public-block registration-block">
    <h2>{block.title || (block.type === "registration" ? "Registration" : "Form")}</h2>
    {submitted ? <p className="registration-success" role="status">Your response was submitted successfully.</p> : <form onSubmit={submit}>
      {fields.map(field=><label className={field.type==="checkbox"?"public-checkbox-field":""} key={field.name}>
      {field.type==="checkbox" ? <><input name={field.name} type="checkbox" required={Boolean(field.required)}/>{field.label}</> : <>{field.label}{field.type==="long_text" ? <textarea name={field.name} rows="4" maxLength="5000" required={Boolean(field.required)}/> : field.type==="dropdown" ? <select name={field.name} required={Boolean(field.required)} defaultValue=""><option value="" disabled>Select an option</option>{field.options?.map(option=><option key={option} value={option}>{option}</option>)}</select> : <input name={field.name} type={field.type==="short_text"?"text":field.type==="phone"?"tel":field.type} maxLength={field.type==="short_text"?500:field.type==="email"?254:undefined} min={block.type==="registration"&&field.name==="age"?1:undefined} max={block.type==="registration"&&field.name==="age"?120:undefined} step={field.type==="number"?"any":undefined} required={Boolean(field.required)}/>}</>}
      </label>)}
      {error && <div className="alert error" role="alert">{error}</div>}
      <button className="button primary" disabled={busy || fields.length===0}>{busy ? "Submitting..." : "Submit response"}</button>
    </form>}
  </section>;
}

function App() {
  return <BrowserRouter><Routes>
    <Route path="/" element={<Navigate to="/dashboard"/>}/>
    <Route path="/login" element={<AuthPage mode="login"/>}/>
    <Route path="/register" element={<AuthPage mode="register"/>}/>
    <Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/>
    <Route path="/responses/:id" element={<Protected><FormResponses/></Protected>}/>
    <Route path="/qr-codes" element={<Protected><QrGenerator/></Protected>}/>
    <Route path="/q/:publicId" element={<PublicQrPage/>}/>
    <Route path="/scan" element={<Navigate to="/dashboard" replace/>}/>
    <Route path="/create" element={<Protected><Editor/></Protected>}/>
    <Route path="/edit/:id" element={<Protected><Editor/></Protected>}/>
    <Route path="/s/:publicId" element={<PublicPage/>}/>
  </Routes></BrowserRouter>;
}

createRoot(document.getElementById("root")).render(<App />);
