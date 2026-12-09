import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { apiRequest, fetchPublicContent, jsonOptions, readCachedContent, writeCachedContent } from "./api.js";

const iconPaths = {
  mail: "M3 6h18v12H3z M3 7l9 7 9-7",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4",
  plane: "M2 13l20-9-5 16-4-6-6-1z",
  notes: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4",
  search: "M10 4a6 6 0 100 12 6 6 0 000-12z M15 15l5 5",
  folder: "M3 6h6l2 2h10v11H3z"
};
const navigationItems = [["Services", "#services"], ["Projects", "#projects"], ["How I work", "#how"], ["Trial", "#offer"], ["About", "#about"]];

function Icon({ name }) {
  return <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={iconPaths[name] || iconPaths.folder} /></svg>;
}

function EditableText({ enabled, label, onEdit, children, as: Element = "span" }) {
  return (
    <Element
      className={enabled ? "editable-content" : undefined}
      role={enabled ? "button" : undefined}
      tabIndex={enabled ? 0 : undefined}
      onClick={enabled ? (event) => { event.preventDefault(); event.stopPropagation(); onEdit(); } : undefined}
      onKeyDown={enabled ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          onEdit();
        }
      } : undefined}
      aria-label={enabled ? `Edit ${label}` : undefined}
      title={enabled ? `Edit ${label}` : undefined}
    >
      {children}
      {enabled && <span className="edit-hint" aria-hidden="true">Edit</span>}
    </Element>
  );
}

function LoginDialog({ onLogin, onClose }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onLogin(password);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="editor-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="admin-login-title">
        <p className="eyebrow">Private editing</p>
        <h2 id="admin-login-title">Enter admin password</h2>
        <label className="editor-field">
          Admin password
          <input autoFocus type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        <div className="editor-actions">
          <button className="button" type="submit" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
          <button className="text-button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function EditDialog({ config, onClose }) {
  const [value, setValue] = useState(config.value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await config.onSave(value);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="editor-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="edit-value-title">
        <h2 id="edit-value-title">Edit {config.label}</h2>
        {config.fields
          ? config.fields.map((field, index) => <label className="editor-field" key={field.key}>
            {field.label}
            {field.multiline
              ? <textarea autoFocus={index === 0} rows="4" maxLength={field.maxLength} value={value[field.key] || ""} onChange={(event) => setValue({ ...value, [field.key]: event.target.value })} />
              : <input autoFocus={index === 0} type={field.type || "text"} maxLength={field.maxLength} value={value[field.key] || ""} onChange={(event) => setValue({ ...value, [field.key]: event.target.value })} />}
          </label>)
          : <label className="editor-field">
            {config.label}
            {config.multiline
              ? <textarea autoFocus rows="6" maxLength={config.maxLength || 6000} value={value} placeholder={config.placeholder} onChange={(event) => setValue(event.target.value)} />
              : <input autoFocus type={config.typeAttribute || "text"} maxLength={config.maxLength || 1500} value={value} placeholder={config.placeholder} onChange={(event) => setValue(event.target.value)} />}
          </label>}
        {error && <p className="admin-error" role="alert">{error}</p>}
        <div className="editor-actions">
          <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button className="text-button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function NewProjectDialog({ onSave, onClose }) {
  const [project, setProject] = useState({ title: "", slug: "", problem: "", whatIDid: "", result: "" });
  const [pdf, setPdf] = useState(null);
  const [thumbnail, setThumbnail] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function updateTitle(title) {
    setProject((current) => ({
      ...current,
      title,
      slug: title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({ ...project, pdf, thumbnail });
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="editor-dialog editor-dialog-wide" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="new-project-title">
        <h2 id="new-project-title">Add a project</h2>
        <label className="editor-field">Project title<input autoFocus maxLength="160" value={project.title} onChange={(event) => updateTitle(event.target.value)} required /></label>
        <label className="editor-field">Problem<textarea rows="2" maxLength="300" value={project.problem} onChange={(event) => setProject({ ...project, problem: event.target.value })} required /></label>
        <label className="editor-field">What I did<textarea rows="2" maxLength="300" value={project.whatIDid} onChange={(event) => setProject({ ...project, whatIDid: event.target.value })} required /></label>
        <label className="editor-field">Result<textarea rows="2" maxLength="300" value={project.result} onChange={(event) => setProject({ ...project, result: event.target.value })} required /></label>
        <div className="editor-file-grid">
          <label className="editor-field">Project PDF (10 MB max)<input type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] || null)} /></label>
          <label className="editor-field">Thumbnail image (25 MB max)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setThumbnail(event.target.files?.[0] || null)} /></label>
        </div>
        <p className="form-note">The project starts hidden. Add both files before making it visible.</p>
        {error && <p className="admin-error" role="alert">{error}</p>}
        <div className="editor-actions">
          <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : "Add project"}</button>
          <button className="text-button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function NewServiceDialog({ onSave, onClose }) {
  const [service, setService] = useState({ title: "", outcome: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(service);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="editor-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="new-service-title">
        <h2 id="new-service-title">Add a service</h2>
        <label className="editor-field">Service name<input autoFocus maxLength="120" value={service.title} onChange={(event) => setService({ ...service, title: event.target.value })} required /></label>
        <label className="editor-field">Outcome<textarea rows="3" maxLength="300" value={service.outcome} onChange={(event) => setService({ ...service, outcome: event.target.value })} required /></label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        <div className="editor-actions">
          <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : "Add service"}</button>
          <button className="text-button" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function usePublicContent() {
  const [data, setData] = useState(readCachedContent);
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    if (!data) setLoading(true);
    try {
      setData(await fetchPublicContent());
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [data]);

  useEffect(() => { load(); }, []);
  return { data, setData, loading, error, retry: load };
}

function usePageMetadata(settings, titleSuffix = "") {
  useEffect(() => {
    if (!settings) return;
    const title = `${settings.seoTitle || "Executive Virtual Assistant | [Name]"}${titleSuffix}`;
    document.title = title;
    const description = settings.seoDescription || "";
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
      document.querySelector(selector)?.setAttribute("content", description);
    }
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
  }, [settings, titleSuffix]);
}

function ScrollToHash() {
  const location = useLocation();
  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(location.hash.slice(1));
    window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, [location.pathname, location.hash]);
  return null;
}

function SiteHeader({ name, editing, onEditName }) {
  const location = useLocation();
  const onHome = location.pathname === "/";
  const [activeHash, setActiveHash] = useState("");

  useEffect(() => {
    if (!onHome) {
      setActiveHash("");
      return undefined;
    }

    const hashes = [...navigationItems.map(([, hash]) => hash), "#contact"];
    let frame = 0;
    const updateActiveSection = () => {
      frame = 0;
      const readingLine = Math.min(260, Math.max(100, window.innerHeight * 0.32));
      const sections = hashes
        .map((hash) => ({ hash, element: document.getElementById(hash.slice(1)) }))
        .filter(({ element }) => element)
        .map(({ hash, element }) => ({ hash, bounds: element.getBoundingClientRect() }));
      const current = sections.find(({ bounds }) => bounds.top <= readingLine && bounds.bottom >= readingLine);
      const previous = sections.filter(({ bounds }) => bounds.top < readingLine).pop();
      setActiveHash((current || previous)?.hash || "");
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateActiveSection);
    };

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    updateActiveSection();
    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [onHome]);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="wordmark" to="/" aria-label={`${name}, home`}>
          <EditableText enabled={editing} label="site name" onEdit={onEditName}>{name}</EditableText>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          {navigationItems.map(([label, hash]) => onHome
            ? <a className={activeHash === hash ? "active" : undefined} aria-current={activeHash === hash ? "location" : undefined} href={hash} key={hash}>{label}</a>
            : <Link to={`/${hash}`} key={hash}>{label}</Link>)}
          <Link className={activeHash === "#contact" ? "nav-contact active" : "nav-contact"} aria-current={activeHash === "#contact" ? "location" : undefined} to="/#contact">Contact</Link>
          <Link className={location.pathname === "/projects" ? "nav-projects active" : "nav-projects"} aria-current={location.pathname === "/projects" ? "page" : undefined} to="/projects">All projects</Link>
        </nav>
      </div>
    </header>
  );
}

function ContentState({ loading, error, retry, hasData }) {
  if (loading && !hasData) {
    return <main className="content-state" aria-live="polite"><span className="spinner" />Loading the portfolio…</main>;
  }
  if (error && !hasData) {
    return (
      <main className="content-state error-state" role="alert">
        <h1>We could not load the portfolio</h1>
        <p>{error}</p>
        <button className="button" type="button" onClick={retry}>Try again</button>
      </main>
    );
  }
  return error
    ? <div className="stale-notice" role="status">Showing the saved version. Live updates are temporarily unavailable. <button type="button" onClick={retry}>Retry</button></div>
    : null;
}

function NairobiClock({ availability, editing, onEdit }) {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setTime(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const formatted = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Nairobi"
  }).format(time);
  return (
    <div className="availability">
      <span className="clock-readout"><span className="clock-dot" />{formatted} in Nairobi (UTC+3)</span>
      <span>
        Available <EditableText enabled={editing} label="availability" onEdit={() => onEdit("availability.hours", "Availability")}>{availability.hours}</EditableText>,
        overlapping with <EditableText enabled={editing} label="client time-zone overlap" onEdit={() => onEdit("availability.overlap", "Client time-zone overlap")}>{availability.overlap}</EditableText>.
      </span>
    </div>
  );
}

function safeVideoEmbed(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    if (["www.youtube.com", "youtube.com"].includes(url.hostname)) {
      const id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.split("/").pop();
      return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : "";
    }
    if (url.hostname === "www.youtube-nocookie.com" || url.hostname === "player.vimeo.com") return url.href;
    if (["loom.com", "www.loom.com"].includes(url.hostname)) {
      return url.pathname.includes("/embed/") ? url.href : `https://www.loom.com/embed/${url.pathname.split("/").filter(Boolean).pop()}`;
    }
  } catch {
    return "";
  }
  return "";
}

function ProjectCard({
  project,
  compact = false,
  editing = false,
  onEditField,
  onUploadPdf,
  onUploadThumbnail,
  onToggleVisibility,
  onMove,
  onDelete
}) {
  const pdfInput = useRef(null);
  const thumbnailInput = useRef(null);
  const hasProjectFiles = Boolean(project.pdfFileId && project.thumbnailFileId);
  const visibilityMessage = project.visible
    ? "Published on your site."
    : hasProjectFiles
      ? "Ready to publish. Visitors cannot see it yet."
      : "Draft only. Upload both a PDF and thumbnail, then publish it.";
  const pageSize = project.fileSize
    ? `${project.pageCount} ${project.pageCount === 1 ? "page" : "pages"} · ${(project.fileSize / (1024 * 1024)).toFixed(2)} MB`
    : "";
  return (
    <article className={`project-card${compact ? " project-card-compact" : ""}${editing ? " project-card-editing" : ""}`}>
      <div className="project-image">
        {project.thumbnailUrl
          ? <img src={project.thumbnailUrl} alt={`${project.title} first-page preview`} loading="lazy" />
          : <div className="project-image-empty"><Icon name="folder" /><span>Preview coming soon</span></div>}
      </div>
      {editing && <div className="project-edit-actions">
        <input ref={thumbnailInput} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onUploadThumbnail(project, file);
          event.target.value = "";
        }} />
        <input ref={pdfInput} hidden type="file" accept="application/pdf,.pdf" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onUploadPdf(project, file);
          event.target.value = "";
        }} />
        <button className="text-button" type="button" onClick={() => thumbnailInput.current?.click()}>{project.thumbnailFileId ? "Replace thumbnail" : "Upload thumbnail"}</button>
        <button className="text-button" type="button" onClick={() => pdfInput.current?.click()}>{project.pdfFileId ? "Replace PDF" : "Upload PDF"}</button>
        <button className="text-button" type="button" disabled={!hasProjectFiles} onClick={() => onToggleVisibility(project)}>{project.visible ? "Unpublish project" : "Publish project"}</button>
        <button className="text-button" type="button" onClick={() => onMove(project, -1)} aria-label={`Move ${project.title} earlier`}>Move up</button>
        <button className="text-button" type="button" onClick={() => onMove(project, 1)} aria-label={`Move ${project.title} later`}>Move down</button>
        <button className="text-button danger-text" type="button" onClick={() => onDelete(project)}>Delete</button>
      </div>}
      {editing && <p className={`project-visibility-status${project.visible ? " is-published" : ""}`} role="status">{visibilityMessage}</p>}
      <div className="project-card-body">
        <div className="project-tags"><span className="tag">Sample project</span><span className="fictional-note">Fictional scenario</span></div>
        <h3><EditableText enabled={editing} label="project title" onEdit={() => onEditField(project, "title")}>{project.title}</EditableText></h3>
        <dl className="project-summary">
          <div><dt>Problem</dt><dd><EditableText enabled={editing} label="problem summary" onEdit={() => onEditField(project, "problem")}>{project.problem}</EditableText></dd></div>
          <div><dt>What I did</dt><dd><EditableText enabled={editing} label="work summary" onEdit={() => onEditField(project, "whatIDid")}>{project.whatIDid}</EditableText></dd></div>
          <div><dt>Result</dt><dd><EditableText enabled={editing} label="result summary" onEdit={() => onEditField(project, "result")}>{project.result}</EditableText></dd></div>
        </dl>
        {!compact && pageSize && <p className="file-meta">{pageSize}</p>}
        {project.pdfUrl
          ? <a className="button project-file-link" href={project.pdfUrl} target="_blank" rel="noopener" aria-label={`View full file for ${project.title}, opens in a new tab`}>View full file <span aria-hidden="true">↗</span></a>
          : <p className="file-meta">{editing ? "Upload a PDF to complete this project." : "Project file coming soon."}</p>}
      </div>
    </article>
  );
}

function Services({ services, editing, onEditService, onAddService, onMoveService, onDeleteService }) {
  return (
    <>
      <div className="service-grid">
        {services.map((service) => (
          <article className="service-item" key={service._id || service.title}>
            <Icon name={service.icon} />
            <h3><EditableText enabled={editing} label="service title" onEdit={() => onEditService(service, "title")}>{service.title}</EditableText></h3>
            <p><EditableText enabled={editing} label="service outcome" onEdit={() => onEditService(service, "outcome")}>{service.outcome}</EditableText></p>
            {editing && <div className="service-edit-actions">
              <button className="text-button" type="button" onClick={() => onMoveService(service, -1)}>Move up</button>
              <button className="text-button" type="button" onClick={() => onMoveService(service, 1)}>Move down</button>
              <button className="text-button danger-text" type="button" onClick={() => onDeleteService(service)}>Delete</button>
            </div>}
          </article>
        ))}
      </div>
      {editing && <button className="button button-outline inline-add-button" type="button" onClick={onAddService}>Add a service</button>}
    </>
  );
}

function hasContactValue(value) {
  return typeof value === "string" && value.trim().length > 0 && !value.startsWith("[");
}

function phoneHref(value) {
  if (!hasContactValue(value)) return "";
  const digits = value.replace(/\D/g, "");
  const normalized = value.replace(/[^\d+]/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^\+?\d+$/.test(normalized)
    ? `tel:${normalized}`
    : "";
}

function whatsappHref(value) {
  if (!hasContactValue(value)) return "";
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `https://wa.me/${digits}` : "";
}

function ContactOption({ title, value, href, emptyLabel, editing, onEdit, actionLabel }) {
  return (
    <article className="contact-option">
      <h3>{title}</h3>
      <p>{editing
        ? <EditableText enabled label={`${title} contact`} onEdit={onEdit}>{hasContactValue(value) ? value : emptyLabel}</EditableText>
        : href
          ? <a href={href}>{value}</a>
          : <span className="contact-unavailable">Contact details not set</span>}</p>
      {href && !editing && <a className="contact-option-action" href={href}>{actionLabel}<span aria-hidden="true"> ↗</span></a>}
    </article>
  );
}

function HomePage({
  content, error, loading, retry, admin, editing, editorProjects,
  onAdminClick, onToggleEdit, onLogout, onEditSetting, onEditService, onEditProject,
  onEditSeo, onAddService, onAddProject, onUploadHeadshot, onUploadIntroVideo, onUploadPdf,
  onUploadThumbnail, onToggleProject, onMoveProject, onDeleteProject,
  onMoveService, onDeleteService, editorTestimonials, onEditTestimonial,
  onAddTestimonial, onToggleTestimonial, onDeleteTestimonial
}) {
  const headshotInput = useRef(null);
  const videoInput = useRef(null);
  const { settings, services, projects, testimonials } = content || {};
  usePageMetadata(settings);
  if (!content) return <ContentState loading={loading} error={error} retry={retry} hasData={false} />;
  const projectList = editing ? editorProjects : projects;
  const videoUrl = safeVideoEmbed(settings.videoEmbedUrl);
  const emailTarget = hasContactValue(settings.email) ? `mailto:${settings.email}` : "";
  const mailto = emailTarget || "#contact";
  const phoneTarget = phoneHref(settings.phone);
  const callTarget = phoneTarget || "#contact";
  return (
    <>
      <ContentState loading={loading} error={error} retry={retry} hasData />
      <SiteHeader
        name={settings.name}
        editing={editing}
        onEditName={() => onEditSetting("name", "Name")}
      />
      <main>
        <section className="hero section-wrap" id="top">
          <div className="hero-copy">
            <p className="eyebrow">Executive support, thoughtfully handled</p>
            <h1><EditableText enabled={editing} label="name" onEdit={() => onEditSetting("name", "Name")}>{settings.name}</EditableText></h1>
            <p className="hero-position"><EditableText enabled={editing} label="positioning line" onEdit={() => onEditSetting("positioning", "Positioning line", true)}>{settings.positioning}</EditableText></p>
            <div className="hero-actions">
              <a className="button" href={callTarget}>
                <EditableText enabled={editing} label="phone number" onEdit={() => onEditSetting("phone", "Phone number", false, "tel")}>Call me</EditableText>
              </a>
              <a className="button button-outline" href={mailto}>
                <EditableText enabled={editing} label="contact email" onEdit={() => onEditSetting("email", "Contact email", false, "email")}>Email me</EditableText>
              </a>
            </div>
            <NairobiClock availability={settings.availability} editing={editing} onEdit={onEditSetting} />
          </div>
          <div
            className={`headshot${settings.headshotFileId ? " has-image" : ""}${editing ? " editable-media" : ""}`}
            onClick={editing ? () => headshotInput.current?.click() : undefined}
            role={editing ? "button" : undefined}
            tabIndex={editing ? 0 : undefined}
            onKeyDown={editing ? (event) => {
              if (event.key === "Enter" || event.key === " ") headshotInput.current?.click();
            } : undefined}
          >
            <input ref={headshotInput} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUploadHeadshot(file);
              event.target.value = "";
            }} />
            {settings.headshotFileId
              ? <img src={`/api/files/${settings.headshotFileId}`} alt={`${settings.name} headshot`} />
              : <div className="headshot-placeholder"><span>Portrait</span><small>{editing ? "Click to add your headshot" : "Portrait"}</small></div>}
            {editing && <span className="media-edit-hint">Change headshot</span>}
          </div>
        </section>

        <section className="intro-video section-wrap" aria-labelledby="video-title">
          <div className={`video-frame${editing ? " editable-media" : ""}`} onClick={editing ? () => videoInput.current?.click() : undefined}>
            <input ref={videoInput} hidden type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUploadIntroVideo(file);
              event.target.value = "";
            }} />
            {videoUrl
              ? <iframe src={videoUrl} title="Meet me in 60 seconds" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
              : settings.videoFileId
                ? <video controls preload="metadata" src={`/api/files/${settings.videoFileId}`} aria-label="Meet me in 60 seconds" />
              : <div className="video-placeholder"><span className="play-mark" aria-hidden="true">▶</span><span>{editing ? "Click to add an intro video" : "Meet me in 60 seconds"}</span></div>}
            {editing && <span className="media-edit-hint">Change intro video</span>}
          </div>
          {editing && <div className="video-edit-actions">
            <button className="text-button" type="button" onClick={() => videoInput.current?.click()}>{videoUrl || settings.videoFileId ? "Replace intro video" : "Upload intro video"}</button>
            <button className="text-button" type="button" onClick={() => onEditSetting("videoEmbedUrl", "YouTube, Vimeo, or Loom embed link")}>Edit video link instead</button>
          </div>}
          <p id="video-title" className="video-caption">Meet me in 60 seconds.</p>
        </section>

        <section className="section-wrap" id="services">
          <div className="section-heading"><h2>What I handle</h2><p>Practical support that keeps the details moving.</p></div>
          <Services
            services={editing ? content.editorServices || services : services}
            editing={editing}
            onEditService={onEditService}
            onAddService={onAddService}
            onMoveService={onMoveService}
            onDeleteService={onDeleteService}
          />
        </section>

        <section className="project-preview section-band" id="projects">
          <div className="section-wrap">
            <div className="section-heading">
              <h2>Sample projects</h2>
              <p>Every example uses made-up people and companies. These are sample projects, not client work.</p>
            </div>
            {editing && <button className="button button-outline inline-add-button" type="button" onClick={onAddProject}>Add a project</button>}
            {projectList.length > 0 ? <div className="project-grid">
              {projectList.map((project) => <ProjectCard
                project={project}
                compact
                editing={editing}
                onEditField={onEditProject}
                onUploadPdf={onUploadPdf}
                onUploadThumbnail={onUploadThumbnail}
                onToggleVisibility={onToggleProject}
                onMove={onMoveProject}
                onDelete={onDeleteProject}
                key={project._id || project.slug}
              />)}
            </div> : <p className="project-empty-state">
              {editing ? "No project samples yet. Add one, upload its PDF and thumbnail, then publish it." : "Project samples are being prepared and will appear here soon."}
            </p>}
            <div className="section-action"><Link className="button button-outline" to="/projects">See all projects</Link></div>
          </div>
        </section>

        <section className="section-wrap" id="how">
          <div className="section-heading"><h2>How I work</h2><p>Clear expectations, careful access, and steady follow-through.</p></div>
          <div className="work-columns">
            <div><h3>Getting started</h3><ol className="onboarding-list">{settings.onboardingSteps.map((step, index) => <li key={`${step}-${index}`}><span className="step-number">{index + 1}</span><EditableText enabled={editing} label="onboarding steps" onEdit={() => onEditSetting("onboardingSteps", "Onboarding steps", true, "lines")}>{step}</EditableText></li>)}</ol></div>
            <div><h3>Communication</h3><dl className="communication-list">
              <dt>Daily check-in</dt><dd><EditableText enabled={editing} label="daily check-in" onEdit={() => onEditSetting("communication.daily", "Daily check-in", true)}>{settings.communication.daily}</EditableText></dd>
              <dt>Weekly summary</dt><dd><EditableText enabled={editing} label="weekly summary" onEdit={() => onEditSetting("communication.weekly", "Weekly summary", true)}>{settings.communication.weekly}</EditableText></dd>
              <dt>Response time</dt><dd><EditableText enabled={editing} label="response time" onEdit={() => onEditSetting("communication.responseTime", "Response time", true)}>{settings.communication.responseTime}</EditableText></dd>
            </dl></div>
            <div><h3>Confidentiality</h3><ul className="plain-list">{settings.confidentiality.map((item, index) => <li key={`${item}-${index}`}><EditableText enabled={editing} label="confidentiality practices" onEdit={() => onEditSetting("confidentiality", "Confidentiality practices", true, "lines")}>{item}</EditableText></li>)}</ul>
              <p className="nda-note"><EditableText enabled={editing} label="NDA statement" onEdit={() => onEditSetting("ndaText", "NDA statement", true)}>{settings.ndaText}</EditableText></p>
              <p className="template-note">This is a template for portfolio and learning use. It is not legal advice.</p></div>
          </div>
        </section>

        <section className="tools-band">
          <div className="section-wrap">
            <div className="section-heading"><h2>Tools I use</h2></div>
            <ul className="tools-list">{settings.tools.map((tool, index) => <li key={`${tool}-${index}`}><EditableText enabled={editing} label="tools list" onEdit={() => onEditSetting("tools", "Tools list", true, "lines")}>{tool}</EditableText></li>)}</ul>
          </div>
        </section>

        <section className="section-wrap" id="offer">
          <div className="offer-panel">
            <div>
              <p className="eyebrow">A clear first step</p>
              <h2><EditableText enabled={editing} label="starter offer title" onEdit={() => onEditSetting("offer.title", "Starter offer title")}>{settings.offer.title}</EditableText></h2>
              <p><EditableText enabled={editing} label="starter offer details" onEdit={() => onEditSetting("offer.text", "Starter offer details", true)}>{settings.offer.text}</EditableText></p>
              <ul className="offer-includes">{settings.offer.includes.map((item, index) => <li key={`${item}-${index}`}><EditableText enabled={editing} label="starter offer inclusions" onEdit={() => onEditSetting("offer.includes", "Starter offer inclusions", true, "lines")}>{item}</EditableText></li>)}</ul>
            </div>
            <div className="offer-price">
              <strong><EditableText enabled={editing} label="offer price" onEdit={() => onEditSetting("offer.price", "Offer price")}>{settings.offer.price}</EditableText></strong>
              <span><EditableText enabled={editing} label="offer availability" onEdit={() => onEditSetting("offer.slots", "Offer availability", true)}>{settings.offer.slots}</EditableText></span>
              <a className="button button-light" href={callTarget}>
                <EditableText enabled={editing} label="phone number" onEdit={() => onEditSetting("phone", "Phone number", false, "tel")}>Call me</EditableText>
              </a>
            </div>
          </div>
        </section>

        {(testimonials.length > 0 || editing) && (
          <section className="section-band" id="testimonials">
            <div className="section-wrap">
              <div className="section-heading"><h2>Kind words</h2></div>
              {editing && <div className="testimonial-editor-note">
                <p>Only publish genuine testimonials you have permission to share.</p>
                <button className="button button-outline" type="button" onClick={onAddTestimonial}>Add a testimonial</button>
              </div>}
              <div className="testimonial-grid">{(editing ? editorTestimonials : testimonials).map((item) => <blockquote key={item._id}>
                <p>{editing
                  ? <EditableText enabled label="testimonial quote" onEdit={() => onEditTestimonial(item, "quote")}>“{item.quote}”</EditableText>
                  : `“${item.quote}”`}</p>
                <footer>{editing
                  ? <EditableText enabled label="testimonial name" onEdit={() => onEditTestimonial(item, "name")}>{item.name}</EditableText>
                  : item.name}<span>{editing
                    ? <EditableText enabled label="testimonial role" onEdit={() => onEditTestimonial(item, "role")}>{item.role}</EditableText>
                    : item.role}</span></footer>
                {editing && <div className="testimonial-edit-actions">
                  <button className="text-button" type="button" onClick={() => onToggleTestimonial(item)}>{item.approved ? "Hide testimonial" : "Show testimonial"}</button>
                  <button className="text-button danger-text" type="button" onClick={() => onDeleteTestimonial(item)}>Delete</button>
                </div>}
              </blockquote>)}</div>
              {editing && editorTestimonials.length === 0 && <p className="form-note">No testimonials yet. Add one only when you have a real client quote and permission to publish it.</p>}
            </div>
          </section>
        )}

        <section className="section-wrap about-section" id="about">
          <div className="section-heading"><h2>About me</h2></div>
          <p><EditableText enabled={editing} label="about me" onEdit={() => onEditSetting("about", "About me", true)}>{settings.about}</EditableText></p>
        </section>

        <section className="contact-band" id="contact">
          <div className="section-wrap contact-layout">
            <div>
              <p className="eyebrow">Start a conversation</p>
              <h2>Let's talk</h2>
              <p>Choose a direct link. Your device will open WhatsApp, your email app, or its calling app.</p>
              <p className="contact-phone-direct">
                <strong>Phone</strong>
                {editing
                  ? <EditableText enabled label="phone number" onEdit={() => onEditSetting("phone", "Phone number", false, "tel")}>{hasContactValue(settings.phone) ? settings.phone : "Add phone number"}</EditableText>
                  : phoneTarget
                    ? <a href={phoneTarget}>{settings.phone}</a>
                    : <span className="contact-unavailable">Phone number not set</span>}
              </p>
            </div>
            <div className="contact-options">
              <ContactOption
                title="WhatsApp"
                value={settings.whatsapp || ""}
                href={whatsappHref(settings.whatsapp)}
                emptyLabel="Add WhatsApp number"
                actionLabel="Start a chat"
                editing={editing}
                onEdit={() => onEditSetting("whatsapp", "WhatsApp number", false, "tel")}
              />
              <ContactOption
                title="Email"
                value={settings.email}
                href={emailTarget}
                emptyLabel="Add contact email"
                actionLabel="Send an email"
                editing={editing}
                onEdit={() => onEditSetting("email", "Contact email", false, "email")}
              />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter
        settings={settings}
        editing={editing}
        admin={admin}
        onAdminClick={onAdminClick}
        onToggleEdit={onToggleEdit}
        onLogout={onLogout}
        onEditSeo={onEditSeo}
        onEditSetting={onEditSetting}
      />
    </>
  );
}

function ProjectsPage({
  content, error, loading, retry, admin, editing, editorProjects,
  onAdminClick, onToggleEdit, onLogout, onEditName, onEditSeo, onEditProject, onAddProject,
  onUploadPdf, onUploadThumbnail, onToggleProject, onMoveProject, onDeleteProject
}) {
  const settings = content?.settings;
  const projectList = editing ? editorProjects : content?.projects || [];
  usePageMetadata(settings, " | Projects");
  if (!content) return <ContentState loading={loading} error={error} retry={retry} hasData={false} />;
  return (
    <>
      <ContentState loading={loading} error={error} retry={retry} hasData />
      <SiteHeader name={settings.name} editing={editing} onEditName={onEditName} />
      <main className="section-wrap projects-page">
        <Link to="/#projects" className="text-link">← Back to the portfolio</Link>
        <div className="section-heading">
          <p className="eyebrow">Portfolio samples</p>
          <h1>Sample projects</h1>
          <p>Every example uses made-up people and companies. These are fictional scenarios, not client work.</p>
        </div>
        {editing && <button className="button button-outline inline-add-button" type="button" onClick={onAddProject}>Add a project</button>}
        {projectList.length > 0 ? <div className="project-grid project-grid-full">
          {projectList.map((project) => <ProjectCard
            project={project}
            editing={editing}
            onEditField={onEditProject}
            onUploadPdf={onUploadPdf}
            onUploadThumbnail={onUploadThumbnail}
            onToggleVisibility={onToggleProject}
            onMove={onMoveProject}
            onDelete={onDeleteProject}
            key={project._id || project.slug}
          />)}
        </div> : <p className="project-empty-state">
          {editing ? "No project samples yet. Add one, upload its PDF and thumbnail, then publish it." : "Project samples are being prepared and will appear here soon."}
        </p>}
      </main>
      <SiteFooter
        settings={settings}
        editing={editing}
        admin={admin}
        onAdminClick={onAdminClick}
        onToggleEdit={onToggleEdit}
        onLogout={onLogout}
        onEditSeo={onEditSeo}
        onEditSetting={onEditName}
      />
    </>
  );
}

function SiteFooter({ settings, editing, admin, onAdminClick, onToggleEdit, onLogout, onEditSeo, onEditSetting }) {
  const year = new Date().getFullYear();
  const mailto = hasContactValue(settings.email) ? `mailto:${settings.email}` : "#contact";
  return (
    <footer className="site-footer">
      <div className="section-wrap footer-inner">
        <span>© {year} <EditableText enabled={editing} label="name" onEdit={() => onEditSetting("name", "Name")}>{settings.name}</EditableText></span>
        <div><a href={mailto}>Email</a><Link to="/projects">Projects</Link><Link to="/#contact">Contact</Link></div>
      </div>
      <div className="footer-admin section-wrap">
        {!admin
          ? <button className="footer-admin-button" type="button" onClick={onAdminClick}>Admin</button>
          : <div className="footer-admin-controls">
            <button type="button" onClick={onToggleEdit}>{editing ? "Done editing" : "Edit site"}</button>
            {editing && <button type="button" onClick={onEditSeo}>SEO</button>}
            <button type="button" onClick={onLogout}>Sign out</button>
          </div>}
      </div>
    </footer>
  );
}

export default function App() {
  const publicContent = usePublicContent();
  const location = useLocation();
  const navigate = useNavigate();
  const routeKey = useMemo(() => `${location.pathname}${location.hash}`, [location.pathname, location.hash]);
  const [admin, setAdmin] = useState(null);
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [editing, setEditing] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [editorServices, setEditorServices] = useState([]);
  const [editorProjects, setEditorProjects] = useState([]);
  const [editorTestimonials, setEditorTestimonials] = useState([]);
  const [notice, setNotice] = useState("");

  function applyContent(update) {
    publicContent.setData((current) => {
      if (!current) return current;
      const next = update(current);
      writeCachedContent(next);
      return next;
    });
  }

  const refreshEditorContent = useCallback(async () => {
    const [serviceData, projectData, testimonialData] = await Promise.all([
      apiRequest("/api/admin/services"),
      apiRequest("/api/admin/projects"),
      apiRequest("/api/admin/testimonials")
    ]);
    setEditorServices(serviceData.services);
    setEditorProjects(projectData.projects.map(projectWithUrls));
    setEditorTestimonials(testimonialData.testimonials);
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest("/api/admin/me")
      .then(({ admin: current }) => {
        if (!active) return;
        setAdmin(current);
        setEditing(true);
      })
      .catch((error) => {
        if (error.status !== 401 && active) setNotice(error.message);
      })
      .finally(() => { if (active) setCheckingAdmin(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!admin) return;
    refreshEditorContent().catch((error) => setNotice(error.message));
  }, [admin, refreshEditorContent]);

  useEffect(() => {
    if (location.pathname === "/admin" && !checkingAdmin && !admin) setLoginOpen(true);
    if (admin) setLoginOpen(false);
  }, [admin, checkingAdmin, location.pathname]);

  function editSetting(path, label, multiline = false, mode = "text") {
    const currentSettings = publicContent.data?.settings;
    if (!currentSettings) return;
    const currentValue = getPathValue(currentSettings, path);
    setDialog({
      type: "edit",
      label,
      value: mode === "lines" ? (currentValue || []).join("\n") : String(currentValue ?? ""),
      multiline,
      typeAttribute: mode === "email" ? "email" : mode === "tel" ? "tel" : "text",
      maxLength: mode === "lines" ? 6000 : mode === "tel" ? 32 : 1500,
      onSave: async (draft) => {
        const value = mode === "lines"
          ? draft.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
          : draft;
        await saveSettingsPath(path, value);
      }
    });
  }

  function editSeo() {
    const settings = publicContent.data?.settings;
    if (!settings) return;
    setDialog({
      type: "edit",
      label: "search preview",
      value: { seoTitle: settings.seoTitle, seoDescription: settings.seoDescription },
      fields: [
        { key: "seoTitle", label: "Page title", maxLength: 200 },
        { key: "seoDescription", label: "Search description", maxLength: 320, multiline: true }
      ],
      onSave: async (value) => {
        const next = { ...publicContent.data.settings, ...value };
        const result = await apiRequest("/api/admin/settings", jsonOptions("PUT", next));
        applyContent((current) => ({ ...current, settings: result.settings }));
        setNotice("Search preview saved.");
      }
    });
  }

  async function saveSettingsPath(path, value) {
    const settings = updatePathValue(publicContent.data.settings, path, value);
    const result = await apiRequest("/api/admin/settings", jsonOptions("PUT", settings));
    applyContent((current) => ({ ...current, settings: result.settings }));
    setNotice(`${path.split(".").pop()} saved.`);
  }

  async function login(password) {
    const result = await apiRequest("/api/admin/login", jsonOptions("POST", { password }));
    setAdmin(result.admin);
    setEditing(true);
    setLoginOpen(false);
    await publicContent.retry();
  }

  async function logout() {
    try {
      await apiRequest("/api/admin/logout", { method: "POST" });
      setAdmin(null);
      setEditing(false);
      setEditorServices([]);
      setEditorProjects([]);
      setEditorTestimonials([]);
      setNotice("");
      if (location.pathname === "/admin") navigate("/");
    } catch (error) {
      setNotice(error.message);
    }
  }

  function openServiceEditor(service, field) {
    setDialog({
      type: "edit",
      label: field === "title" ? "service name" : "service outcome",
      value: service[field],
      multiline: field === "outcome",
      maxLength: field === "title" ? 120 : 300,
      onSave: (value) => saveService(service, { [field]: value })
    });
  }

  async function saveService(service, patch) {
    const payload = {
      title: service.title,
      outcome: service.outcome,
      icon: service.icon || "folder",
      order: service.order || 0,
      ...patch
    };
    const result = service._id
      ? await apiRequest(`/api/admin/services/${service._id}`, jsonOptions("PUT", payload))
      : await apiRequest("/api/admin/services", jsonOptions("POST", payload));
    const saved = result.service;
    setEditorServices((current) => service._id
      ? current.map((item) => item._id === saved._id ? saved : item)
      : [...current, saved]);
    applyContent((current) => ({
      ...current,
      services: service._id
        ? current.services.map((item) => item._id === saved._id ? saved : item)
        : [...current.services, saved]
    }));
    setNotice("Service saved.");
  }

  function openProjectEditor(project, field) {
    setDialog({
      type: "edit",
      label: `project ${field === "whatIDid" ? "work" : field}`,
      value: project[field],
      multiline: field !== "title",
      maxLength: field === "title" ? 160 : 300,
      onSave: (value) => saveProject(project, { [field]: value })
    });
  }

  function projectPayload(project, patch = {}) {
    const next = { ...project, ...patch };
    if (patch.title && !project._id) {
      next.slug = patch.title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    }
    return {
      slug: next.slug,
      title: next.title,
      problem: next.problem,
      whatIDid: next.whatIDid,
      result: next.result,
      pdfFileId: next.pdfFileId || null,
      thumbnailFileId: next.thumbnailFileId || null,
      visible: Boolean(next.visible),
      order: Number.isInteger(next.order) ? next.order : editorProjects.length
    };
  }

  async function saveProject(project, patch = {}) {
    const payload = projectPayload(project, patch);
    const result = project._id
      ? await apiRequest(`/api/admin/projects/${project._id}`, jsonOptions("PUT", payload))
      : await apiRequest("/api/admin/projects", jsonOptions("POST", payload));
    const saved = projectWithUrls(result.project);
    setEditorProjects((current) => project._id
      ? current.map((item) => item._id === saved._id ? saved : item)
      : [...current, saved]);
    applyContent((current) => {
      const publicProjects = current.projects.filter((item) => item._id !== saved._id);
      if (saved.visible && saved.pdfFileId && saved.thumbnailFileId) publicProjects.push(saved);
      return { ...current, projects: publicProjects.sort((a, b) => a.order - b.order) };
    });
    if (Object.prototype.hasOwnProperty.call(patch, "visible")) {
      setNotice(saved.visible ? "Project published." : "Project unpublished.");
    } else {
      setNotice(saved.visible ? "Project updated." : "Project saved as a draft.");
    }
    return saved;
  }

  async function uploadAdminFile(file) {
    const form = new FormData();
    form.append("file", file);
    const result = await apiRequest("/api/admin/files", { method: "POST", body: form });
    return result.file;
  }

  async function removePendingFiles(ids) {
    await Promise.allSettled(ids.map((id) => apiRequest(`/api/admin/files/${id}`, { method: "DELETE" })));
  }

  async function uploadHeadshot(file) {
    const uploaded = await uploadAdminFile(file);
    try {
      await saveSettingsPath("headshotFileId", uploaded.id);
    } catch (error) {
      await removePendingFiles([uploaded.id]);
      throw error;
    }
  }

  async function uploadIntroVideo(file) {
    const mimeTypes = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
    const extension = file.name.split(".").pop()?.toLowerCase();
    const mimeType = ["video/mp4", "video/webm", "video/quicktime"].includes(file.type)
      ? file.type
      : mimeTypes[extension];
    if (!mimeType || file.size > 250 * 1024 * 1024) throw new Error("Choose an MP4, WebM, or MOV video up to 250 MB.");

    let fileId;
    try {
      const details = await apiRequest("/api/admin/videos/presign", jsonOptions("POST", {
        filename: file.name,
        mimeType,
        size: file.size
      }));
      fileId = details.file.id;
      const response = await fetch(details.uploadUrl, { method: "PUT", headers: details.headers, body: file });
      if (!response.ok) throw new Error("The video could not be uploaded to storage.");
      await apiRequest(`/api/admin/videos/${fileId}/confirm`, { method: "POST" });
      const settings = updatePathValue(publicContent.data.settings, "videoFileId", fileId);
      const withVideo = updatePathValue(settings, "videoEmbedUrl", "");
      const result = await apiRequest("/api/admin/settings", jsonOptions("PUT", withVideo));
      applyContent((current) => ({ ...current, settings: result.settings }));
      setNotice("Intro video saved.");
    } catch (error) {
      if (fileId) await removePendingFiles([fileId]);
      throw error;
    }
  }

  async function uploadProjectAsset(project, file, field) {
    const uploaded = await uploadAdminFile(file);
    try {
      await saveProject(project, { [field]: uploaded.id });
    } catch (error) {
      await removePendingFiles([uploaded.id]);
      throw error;
    }
  }

  async function createProject(project) {
    const createdIds = [];
    try {
      const pdf = project.pdf ? await uploadAdminFile(project.pdf) : null;
      if (pdf) createdIds.push(pdf.id);
      const thumbnail = project.thumbnail ? await uploadAdminFile(project.thumbnail) : null;
      if (thumbnail) createdIds.push(thumbnail.id);
      const saved = await saveProject({
        ...project,
        pdfFileId: pdf?.id || null,
        thumbnailFileId: thumbnail?.id || null,
        visible: false,
        order: editorProjects.length
      });
      return saved;
    } catch (error) {
      await removePendingFiles(createdIds);
      throw error;
    }
  }

  async function toggleProject(project) {
    await saveProject(project, { visible: !project.visible });
  }

  async function createService(service) {
    const result = await apiRequest("/api/admin/services", jsonOptions("POST", {
      ...service,
      icon: "folder",
      order: editorServices.length
    }));
    setEditorServices((current) => [...current, result.service]);
    applyContent((current) => ({ ...current, services: [...current.services, result.service] }));
    setNotice("Service added.");
  }

  async function moveService(service, direction) {
    const reordered = [...editorServices];
    const from = reordered.findIndex((item) => item._id === service._id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= reordered.length) return;
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const result = await apiRequest("/api/admin/services/reorder", jsonOptions("PUT", {
      ids: reordered.map((item) => item._id)
    }));
    setEditorServices(result.services);
    applyContent((current) => ({ ...current, services: result.services }));
    setNotice("Services reordered.");
  }

  async function deleteService(service) {
    if (!window.confirm(`Delete the service “${service.title}”?`)) return;
    await apiRequest(`/api/admin/services/${service._id}`, { method: "DELETE" });
    setEditorServices((current) => current.filter((item) => item._id !== service._id));
    applyContent((current) => ({
      ...current,
      services: current.services.filter((item) => item._id !== service._id)
    }));
    setNotice("Service deleted.");
  }

  async function moveProject(project, direction) {
    const reordered = [...editorProjects];
    const from = reordered.findIndex((item) => item._id === project._id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= reordered.length) return;
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    const result = await apiRequest("/api/admin/projects/reorder", jsonOptions("PUT", {
      ids: reordered.map((item) => item._id)
    }));
    const projects = result.projects.map(projectWithUrls);
    setEditorProjects(projects);
    applyContent((current) => ({ ...current, projects: current.projects.map((item) => {
      const updated = projects.find((projectItem) => projectItem._id === item._id);
      return updated || item;
    }).sort((a, b) => a.order - b.order) }));
    setNotice("Projects reordered.");
  }

  async function deleteProject(project) {
    if (!window.confirm(`Delete the project “${project.title}” and its uploaded files?`)) return;
    await apiRequest(`/api/admin/projects/${project._id}`, { method: "DELETE" });
    setEditorProjects((current) => current.filter((item) => item._id !== project._id));
    applyContent((current) => ({
      ...current,
      projects: current.projects.filter((item) => item._id !== project._id)
    }));
    setNotice("Project deleted.");
  }

  function openTestimonialEditor(testimonial, field) {
    setDialog({
      type: "edit",
      label: testimonial._id ? `testimonial ${field}` : "real testimonial",
      value: testimonial._id ? testimonial[field] : { quote: "", name: "", role: "" },
      multiline: field === "quote",
      maxLength: field === "quote" ? 1200 : field === "name" ? 120 : 160,
      fields: testimonial._id ? undefined : [
        { key: "quote", label: "Genuine client quote", maxLength: 1200, multiline: true },
        { key: "name", label: "Client name", maxLength: 120 },
        { key: "role", label: "Client role", maxLength: 160 }
      ],
      onSave: (value) => saveTestimonial(testimonial, field ? { [field]: value } : value)
    });
  }

  async function saveTestimonial(testimonial, patch) {
    const payload = {
      quote: testimonial.quote || "",
      name: testimonial.name || "",
      role: testimonial.role || "",
      approved: testimonial.approved === true,
      ...patch
    };
    const result = testimonial._id
      ? await apiRequest(`/api/admin/testimonials/${testimonial._id}`, jsonOptions("PUT", payload))
      : await apiRequest("/api/admin/testimonials", jsonOptions("POST", payload));
    const saved = result.testimonial;
    setEditorTestimonials((current) => testimonial._id
      ? current.map((item) => item._id === saved._id ? saved : item)
      : [saved, ...current]);
    applyContent((current) => ({
      ...current,
      testimonials: saved.approved
        ? [...current.testimonials.filter((item) => item._id !== saved._id), saved]
        : current.testimonials.filter((item) => item._id !== saved._id)
    }));
    setNotice(testimonial._id ? "Testimonial saved." : "Testimonial added as hidden.");
  }

  async function toggleTestimonial(testimonial) {
    await saveTestimonial(testimonial, { approved: !testimonial.approved });
  }

  async function deleteTestimonial(testimonial) {
    if (!window.confirm(`Delete the testimonial from “${testimonial.name}”?`)) return;
    await apiRequest(`/api/admin/testimonials/${testimonial._id}`, { method: "DELETE" });
    setEditorTestimonials((current) => current.filter((item) => item._id !== testimonial._id));
    applyContent((current) => ({
      ...current,
      testimonials: current.testimonials.filter((item) => item._id !== testimonial._id)
    }));
    setNotice("Testimonial deleted.");
  }

  useEffect(() => {
    if (location.pathname === "/admin") return;
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1));
      window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    }
  }, [routeKey, publicContent.data]);

  const content = publicContent.data
    ? { ...publicContent.data, editorServices }
    : publicContent.data;
  const pageProps = {
    ...publicContent,
    content,
    admin: Boolean(admin),
    editing: Boolean(admin && editing),
    editorProjects,
    editorTestimonials,
    onAdminClick: () => admin ? setEditing(true) : setLoginOpen(true),
    onToggleEdit: () => setEditing((current) => !current),
    onLogout: logout,
    onEditName: editSetting,
    onEditSetting: editSetting,
    onEditSeo: editSeo,
    onEditService: openServiceEditor,
    onEditProject: openProjectEditor,
    onAddService: () => setDialog({ type: "new-service" }),
    onAddProject: () => setDialog({ type: "new-project" }),
    onUploadHeadshot: (file) => uploadHeadshot(file).catch((error) => setNotice(error.message)),
    onUploadIntroVideo: (file) => uploadIntroVideo(file).catch((error) => setNotice(error.message)),
    onUploadPdf: (project, file) => uploadProjectAsset(project, file, "pdfFileId").catch((error) => setNotice(error.message)),
    onUploadThumbnail: (project, file) => uploadProjectAsset(project, file, "thumbnailFileId").catch((error) => setNotice(error.message)),
    onToggleProject: (project) => toggleProject(project).catch((error) => setNotice(error.message)),
    onMoveService: (service, direction) => moveService(service, direction).catch((error) => setNotice(error.message)),
    onDeleteService: (service) => deleteService(service).catch((error) => setNotice(error.message)),
    onMoveProject: (project, direction) => moveProject(project, direction).catch((error) => setNotice(error.message)),
    onDeleteProject: (project) => deleteProject(project).catch((error) => setNotice(error.message)),
    onEditTestimonial: (testimonial, field) => openTestimonialEditor(testimonial, field),
    onAddTestimonial: () => openTestimonialEditor({}, null),
    onToggleTestimonial: (testimonial) => toggleTestimonial(testimonial).catch((error) => setNotice(error.message)),
    onDeleteTestimonial: (testimonial) => deleteTestimonial(testimonial).catch((error) => setNotice(error.message))
  };

  return (
    <>
      <ScrollToHash />
      <Routes>
        <Route path="/" element={<HomePage {...pageProps} />} />
        <Route path="/projects" element={<ProjectsPage {...pageProps} />} />
        <Route path="/admin" element={<HomePage {...pageProps} />} />
        <Route path="*" element={<HomePage {...pageProps} />} />
      </Routes>
      {loginOpen && <LoginDialog onLogin={login} onClose={() => setLoginOpen(false)} />}
      {dialog?.type === "edit" && <EditDialog config={dialog} onClose={() => setDialog(null)} />}
      {dialog?.type === "new-project" && <NewProjectDialog onSave={createProject} onClose={() => setDialog(null)} />}
      {dialog?.type === "new-service" && <NewServiceDialog onSave={createService} onClose={() => setDialog(null)} />}
      {notice && <div className="editor-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss message">×</button></div>}
    </>
  );
}

function getPathValue(source, path) {
  return path.split(".").reduce((value, part) => value?.[part], source);
}

function updatePathValue(source, path, value) {
  const parts = path.split(".");
  const result = { ...source };
  let destination = result;
  let original = source;
  for (const part of parts.slice(0, -1)) {
    destination[part] = { ...original[part] };
    destination = destination[part];
    original = original[part];
  }
  destination[parts[parts.length - 1]] = value;
  return result;
}

function projectWithUrls(project) {
  return {
    ...project,
    pdfUrl: project.pdfFileId ? `/api/files/${project.pdfFileId}` : null,
    thumbnailUrl: project.thumbnailFileId ? `/api/files/${project.thumbnailFileId}?variant=thumbnail` : null
  };
}
