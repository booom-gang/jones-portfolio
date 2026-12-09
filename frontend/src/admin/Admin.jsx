import { useEffect, useMemo, useState } from "react";
import { apiRequest, jsonOptions } from "../api.js";

const emptyService = { title: "", outcome: "", icon: "folder", order: 0 };
const emptyProject = { title: "", slug: "", problem: "", whatIDid: "", result: "", pdfFileId: null, thumbnailFileId: null, visible: false, order: 0 };
const emptyTestimonial = { quote: "", name: "", role: "", approved: false };
const tabs = ["Site settings", "Services", "How I work", "Projects", "Testimonials", "Messages"];

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function linesToList(value) {
  return value.split("\n").map((line) => line.trim()).filter(Boolean);
}

function listToLines(value) {
  return Array.isArray(value) ? value.join("\n") : "";
}

function checkSettings(value) {
  const errors = {};
  if (!value.name?.trim()) errors.name = "Add a name.";
  if (!value.positioning?.trim()) errors.positioning = "Add a positioning line.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email || "")) errors.email = "Enter a valid email address.";
  if (!value.seoTitle?.trim()) errors.seoTitle = "Add an SEO title.";
  if (!value.seoDescription?.trim()) errors.seoDescription = "Add an SEO description.";
  if (!value.about?.trim()) errors.about = "Add a short, honest introduction.";
  return errors;
}

function checkTextSettings(value) {
  const errors = {};
  const stringLimits = {
    daily: 500,
    weekly: 500,
    responseTime: 500,
    ndaText: 500,
    offerTitle: 120,
    offerPrice: 120,
    offerSlots: 240,
    offerText: 1000
  };
  const strings = {
    daily: value.communication?.daily,
    weekly: value.communication?.weekly,
    responseTime: value.communication?.responseTime,
    ndaText: value.ndaText,
    offerTitle: value.offer?.title,
    offerPrice: value.offer?.price,
    offerSlots: value.offer?.slots,
    offerText: value.offer?.text
  };
  for (const [field, limit] of Object.entries(stringLimits)) {
    if (typeof strings[field] !== "string" || strings[field].length > limit) {
      errors[field] = `Keep this field within ${limit} characters.`;
    }
  }
  const lists = {
    onboardingSteps: [value.onboardingSteps, 500],
    confidentiality: [value.confidentiality, 500],
    tools: [value.tools, 100],
    offerIncludes: [value.offer?.includes, 300]
  };
  for (const [field, [items, limit]] of Object.entries(lists)) {
    if (!Array.isArray(items) || items.length > 40 || items.some((item) => typeof item !== "string" || item.trim().length > limit)) {
      errors[field] = `Use up to 40 entries, with no more than ${limit} characters per entry.`;
    }
  }
  return errors;
}

function Field({ label, value, onChange, error, multiline = false, type = "text", maxLength, help, required = false }) {
  const controlProps = {
    value: value ?? "",
    type,
    maxLength,
    required,
    onChange: (event) => onChange(event.target.value),
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${label.replace(/\W/g, "")}-error` : undefined
  };
  return (
    <label className="admin-field">
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      {multiline ? <textarea {...controlProps} rows="4" /> : <input {...controlProps} />}
      {help && <small>{help}</small>}
      {error && <small className="field-error" id={`${label.replace(/\W/g, "")}-error`}>{error}</small>}
    </label>
  );
}

function useAdminSession() {
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    apiRequest("/api/admin/me")
      .then(({ admin: current }) => setAdmin(current))
      .catch((requestError) => {
        if (requestError.status !== 401) setError(requestError.message);
      })
      .finally(() => setChecking(false));
  }, []);
  return { admin, setAdmin, checking, error, setError };
}

function Login({ onLogin, error, setError }) {
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const { admin } = await apiRequest("/api/admin/login", jsonOptions("POST", {
        email: data.get("email"),
        password: data.get("password")
      }));
      onLogin(admin);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="admin-login-wrap">
      <form className="admin-login" onSubmit={submit}>
        <p className="eyebrow">Private area</p>
        <h1>Admin sign in</h1>
        <p>Use the admin email and password configured in Render. The first admin account is created automatically.</p>
        <label className="admin-field"><span>Email</span><input type="email" name="email" autoComplete="username" required maxLength="254" /></label>
        <label className="admin-field"><span>Password</span><input type="password" name="password" autoComplete="current-password" required maxLength="200" /></label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <a className="text-link" href="/">Return to portfolio</a>
      </form>
    </main>
  );
}

function SettingsPanel({ initial, onSave }) {
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [headshotPreview, setHeadshotPreview] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);
  const errors = useMemo(() => checkSettings(settings), [settings]);

  function update(field, value) {
    setSettings((current) => ({ ...current, [field]: value }));
  }

  async function uploadHeadshot(file) {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setError("Headshots must be 1 MB or smaller.");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    setError("");
    try {
      const { file: uploaded } = await apiRequest("/api/admin/files", { method: "POST", body: form });
      setSettings((current) => ({ ...current, headshotFileId: uploaded.id }));
      setHeadshotPreview(`/api/files/${uploaded.id}`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function uploadIntroVideo(file) {
    if (!file) return;
    const extensionMimeTypes = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
    const extension = file.name.split(".").pop()?.toLowerCase();
    const mimeType = ["video/mp4", "video/webm", "video/quicktime"].includes(file.type)
      ? file.type
      : extensionMimeTypes[extension];
    if (!mimeType || !["video/mp4", "video/webm", "video/quicktime"].includes(mimeType)) {
      setError("Choose an MP4, WebM, or MOV video.");
      return;
    }
    if (file.size > 250 * 1024 * 1024) {
      setError("Videos must be 250 MB or smaller.");
      return;
    }

    setVideoBusy(true);
    setError("");
    setMessage("");
    try {
      const { file: upload, uploadUrl, headers } = await apiRequest(
        "/api/admin/videos/presign",
        jsonOptions("POST", { filename: file.name, mimeType, size: file.size })
      );
      const response = await fetch(uploadUrl, { method: "PUT", headers, body: file });
      if (!response.ok) throw new Error("The video could not be uploaded to storage.");
      await apiRequest(`/api/admin/videos/${upload.id}/confirm`, { method: "POST" });
      setSettings((current) => ({ ...current, videoFileId: upload.id, videoEmbedUrl: "" }));
      setMessage("Video uploaded. Save site settings to attach it to the public page.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setVideoBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (Object.keys(errors).length) return;
    setBusy(true);
    try {
      const payload = {
        ...settings,
        availability: {
          ...settings.availability,
          hours: settings.availability.hours,
          overlap: settings.availability.overlap
        },
        onboardingSteps: linesToList(listToLines(settings.onboardingSteps)),
        confidentiality: linesToList(listToLines(settings.confidentiality)),
        tools: linesToList(listToLines(settings.tools)),
        offer: { ...settings.offer, includes: linesToList(listToLines(settings.offer.includes)) }
      };
      const result = await apiRequest("/api/admin/settings", jsonOptions("PUT", payload));
      setSettings(result.settings);
      onSave(result.settings);
      setMessage("Site settings saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-form" onSubmit={save} noValidate>
      <div className="admin-form-heading"><div><h2>Site settings</h2><p>Update the public identity, contact links, and search preview.</p></div></div>
      <div className="admin-form-grid">
        <Field label="Name" value={settings.name} error={errors.name} onChange={(value) => update("name", value)} maxLength={120} required />
        <Field label="Email" value={settings.email} error={errors.email} onChange={(value) => update("email", value)} type="email" maxLength={254} required />
        <Field label="Positioning line" value={settings.positioning} error={errors.positioning} onChange={(value) => update("positioning", value)} multiline maxLength={500} required />
        <Field label="LinkedIn URL" value={settings.linkedin} onChange={(value) => update("linkedin", value)} maxLength={500} />
        <Field label="Booking link" value={settings.booking} onChange={(value) => update("booking", value)} maxLength={500} />
        <Field label="Availability" value={settings.availability.hours} onChange={(value) => update("availability", { ...settings.availability, hours: value })} maxLength={200} help="Add your working days and hours." />
        <Field label="Client time-zone overlap" value={settings.availability.overlap} onChange={(value) => update("availability", { ...settings.availability, overlap: value })} maxLength={200} />
        <Field label="Video embed link" value={settings.videoEmbedUrl} onChange={(value) => update("videoEmbedUrl", value)} maxLength={500} help="YouTube, Vimeo, or Loom HTTPS embed URL." />
        <Field label="SEO title" value={settings.seoTitle} error={errors.seoTitle} onChange={(value) => update("seoTitle", value)} maxLength={200} required />
        <Field label="SEO description" value={settings.seoDescription} error={errors.seoDescription} onChange={(value) => update("seoDescription", value)} multiline maxLength={320} required />
        <Field label="About me" value={settings.about} error={errors.about} onChange={(value) => update("about", value)} multiline maxLength={1500} required />
      </div>
      <div className="admin-subsection">
        <h3>Intro video (optional)</h3>
        <p>For a self-hosted video, upload MP4, WebM, or MOV up to 250 MB. It uploads directly to private storage; YouTube, Vimeo, and Loom links remain available above.</p>
        <label className="file-picker">Choose a video<input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" disabled={videoBusy} onChange={(event) => uploadIntroVideo(event.target.files?.[0])} /></label>
        {settings.videoFileId && (
          <div className="admin-video-preview">
            <video controls preload="metadata" src={`/api/files/${settings.videoFileId}`} />
            <button className="text-button danger-text" type="button" onClick={() => update("videoFileId", null)}>Remove uploaded video</button>
          </div>
        )}
        {videoBusy && <p role="status">Uploading video directly to storage…</p>}
      </div>
      <div className="admin-subsection">
        <h3>Headshot image</h3>
        <div className="upload-row">
          {(headshotPreview || settings.headshotFileId) && <img className="admin-headshot-preview" src={headshotPreview || `/api/files/${settings.headshotFileId}`} alt="Headshot preview" />}
          <label className="file-picker">Choose JPG, PNG, or WebP (1 MB max)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadHeadshot(event.target.files?.[0])} /></label>
          {settings.headshotFileId && <button className="text-button" type="button" onClick={() => { update("headshotFileId", null); setHeadshotPreview(""); }}>Remove headshot</button>}
        </div>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}
      <button className="button" disabled={busy || Object.keys(errors).length > 0}>{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}

function TextSettingsPanel({ initial, onSave }) {
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const communication = settings.communication || {};
  const offer = settings.offer || {};
  const fieldErrors = useMemo(() => checkTextSettings(settings), [settings]);
  const updateList = (field, value) => setSettings((current) => ({ ...current, [field]: linesToList(value) }));
  const updateOfferList = (value) => setSettings((current) => ({ ...current, offer: { ...current.offer, includes: linesToList(value) } }));

  async function save(event) {
    event.preventDefault();
    setMessage("");
    setError("");
    setBusy(true);
    try {
      const result = await apiRequest("/api/admin/settings", jsonOptions("PUT", settings));
      setSettings(result.settings);
      onSave(result.settings);
      setMessage("How-I-work, tools, and offer copy saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="admin-form" onSubmit={save}>
      <div className="admin-form-heading"><div><h2>How I work, tools, and offer</h2><p>Use one item per line. Keep each claim accurate and within the source onboarding pack.</p></div></div>
      <Field label="Onboarding steps" value={listToLines(settings.onboardingSteps)} error={fieldErrors.onboardingSteps} onChange={(value) => updateList("onboardingSteps", value)} multiline maxLength={6000} />
      <div className="admin-form-grid">
        <Field label="Daily check-in" value={communication.daily} error={fieldErrors.daily} onChange={(value) => setSettings({ ...settings, communication: { ...communication, daily: value } })} multiline maxLength={500} />
        <Field label="Weekly summary" value={communication.weekly} error={fieldErrors.weekly} onChange={(value) => setSettings({ ...settings, communication: { ...communication, weekly: value } })} multiline maxLength={500} />
        <Field label="Response time" value={communication.responseTime} error={fieldErrors.responseTime} onChange={(value) => setSettings({ ...settings, communication: { ...communication, responseTime: value } })} multiline maxLength={500} />
      </div>
      <Field label="Confidentiality practices" value={listToLines(settings.confidentiality)} error={fieldErrors.confidentiality} onChange={(value) => updateList("confidentiality", value)} multiline maxLength={6000} />
      <Field label="NDA statement" value={settings.ndaText} error={fieldErrors.ndaText} onChange={(value) => setSettings({ ...settings, ndaText: value })} maxLength={500} />
      <Field label="Tools" value={listToLines(settings.tools)} error={fieldErrors.tools} onChange={(value) => updateList("tools", value)} multiline maxLength={2000} />
      <div className="admin-form-grid">
        <Field label="Offer title" value={offer.title} error={fieldErrors.offerTitle} onChange={(value) => setSettings({ ...settings, offer: { ...offer, title: value } })} maxLength={120} />
        <Field label="Price" value={offer.price} error={fieldErrors.offerPrice} onChange={(value) => setSettings({ ...settings, offer: { ...offer, price: value } })} maxLength={120} />
        <Field label="Availability / slots" value={offer.slots} error={fieldErrors.offerSlots} onChange={(value) => setSettings({ ...settings, offer: { ...offer, slots: value } })} maxLength={240} />
      </div>
      <Field label="Offer description" value={offer.text} error={fieldErrors.offerText} onChange={(value) => setSettings({ ...settings, offer: { ...offer, text: value } })} multiline maxLength={1000} />
      <Field label="Included in the trial" value={listToLines(offer.includes)} error={fieldErrors.offerIncludes} onChange={updateOfferList} multiline maxLength={12000} />
      {error && <p className="admin-error" role="alert">{error}</p>}
      {message && <p className="admin-success" role="status">{message}</p>}
      <button className="button" type="submit" disabled={busy || Object.keys(fieldErrors).length > 0}>{busy ? "Saving…" : "Save copy"}</button>
    </form>
  );
}

function ServicesPanel() {
  const [services, setServices] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(emptyService);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function refresh() {
    const data = await apiRequest("/api/admin/services");
    setServices(data.services);
    setLoaded(true);
  }
  useEffect(() => { refresh().catch((requestError) => setError(requestError.message)); }, []);

  async function save(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      if (editing) await apiRequest(`/api/admin/services/${editing}`, jsonOptions("PUT", form));
      else await apiRequest("/api/admin/services", jsonOptions("POST", { ...form, order: services.length }));
      await refresh();
      setForm(emptyService);
      setEditing("");
      setMessage("Service saved.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }
  async function remove(id) {
    if (!window.confirm("Delete this service?")) return;
    try {
      await apiRequest(`/api/admin/services/${id}`, { method: "DELETE" });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  }
  async function move(index, direction) {
    const next = [...services];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try {
      await apiRequest("/api/admin/services/reorder", jsonOptions("PUT", { ids: next.map((item) => item._id) }));
      setServices(next.map((item, order) => ({ ...item, order })));
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <div className="admin-form">
      <div className="admin-form-heading"><div><h2>Services</h2><p>Edit the six outcomes shown on the public page.</p></div></div>
      {loaded && services.length === 0 && <p className="admin-empty">No services yet. Add each public service using the form below.</p>}
      <div className="admin-list">
        {services.map((service, index) => (
          <article className="admin-list-row" key={service._id}>
            <div><h3>{service.title}</h3><p>{service.outcome}</p></div>
            <div className="row-actions">
              <button className="text-button" type="button" onClick={() => move(index, -1)} aria-label={`Move ${service.title} up`}>↑</button>
              <button className="text-button" type="button" onClick={() => move(index, 1)} aria-label={`Move ${service.title} down`}>↓</button>
              <button className="text-button" type="button" onClick={() => { setEditing(service._id); setForm({ title: service.title, outcome: service.outcome, icon: service.icon, order: service.order }); }}>Edit</button>
              <button className="text-button danger-text" type="button" onClick={() => remove(service._id)}>Delete</button>
            </div>
          </article>
        ))}
      </div>
      <form className="admin-subform" onSubmit={save}>
        <h3>{editing ? "Edit service" : "Add a service"}</h3>
        <div className="admin-form-grid">
          <Field label="Title" value={form.title} onChange={(value) => setForm({ ...form, title: value })} maxLength={120} required />
          <label className="admin-field"><span>Icon</span><select value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })}><option value="mail">Inbox</option><option value="calendar">Calendar</option><option value="plane">Travel</option><option value="notes">Meeting notes</option><option value="search">Research</option><option value="folder">Documents</option></select></label>
        </div>
        <Field label="Outcome" value={form.outcome} onChange={(value) => setForm({ ...form, outcome: value })} multiline maxLength={300} required />
        {error && <p className="admin-error" role="alert">{error}</p>}
        {message && <p className="admin-success" role="status">{message}</p>}
        <div className="row-actions"><button className="button" type="submit">{editing ? "Save service" : "Add service"}</button>{editing && <button className="text-button" type="button" onClick={() => { setEditing(""); setForm(emptyService); }}>Cancel</button>}</div>
      </form>
    </div>
  );
}

function ProjectsPanel() {
  const [projects, setProjects] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(emptyProject);
  const [editing, setEditing] = useState("");
  const [pdf, setPdf] = useState(null);
  const [thumbnail, setThumbnail] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const data = await apiRequest("/api/admin/projects");
    setProjects(data.projects);
    setLoaded(true);
  }
  useEffect(() => { refresh().catch((requestError) => setError(requestError.message)); }, []);

  function edit(project) {
    setEditing(project._id);
    setForm({
      slug: project.slug, title: project.title, problem: project.problem, whatIDid: project.whatIDid,
      result: project.result, pdfFileId: project.pdfFileId, thumbnailFileId: project.thumbnailFileId,
      visible: project.visible, order: project.order
    });
    setPdf(null);
    setThumbnail(null);
  }
  function updateTitle(title) {
    setForm((current) => ({ ...current, title, slug: editing ? current.slug : slugify(title) }));
  }
  async function uploadOne(file, createdIds) {
    if (!file) return null;
    const data = new FormData();
    data.append("file", file);
    const result = await apiRequest("/api/admin/files", { method: "POST", body: data });
    createdIds.push(result.file.id);
    return result.file.id;
  }
  async function save(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    const createdIds = [];
    try {
      const pdfFileId = await uploadOne(pdf, createdIds) || form.pdfFileId;
      const thumbnailFileId = await uploadOne(thumbnail, createdIds) || form.thumbnailFileId;
      const payload = { ...form, pdfFileId, thumbnailFileId, order: editing ? form.order : projects.length };
      if (editing) await apiRequest(`/api/admin/projects/${editing}`, jsonOptions("PUT", payload));
      else await apiRequest("/api/admin/projects", jsonOptions("POST", payload));
      await refresh();
      setEditing("");
      setForm(emptyProject);
      setPdf(null);
      setThumbnail(null);
      setMessage("Project saved.");
    } catch (requestError) {
      const cleanupResults = await Promise.allSettled(createdIds.map((id) => apiRequest(`/api/admin/files/${id}`, { method: "DELETE" })));
      const cleanupFailed = cleanupResults.some((result) => result.status === "rejected");
      setError(cleanupFailed
        ? `${requestError.message} A newly uploaded file could not be removed; review the file uploads before retrying.`
        : requestError.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(project) {
    if (!window.confirm(`Delete “${project.title}” and its unshared files?`)) return;
    try {
      await apiRequest(`/api/admin/projects/${project._id}`, { method: "DELETE" });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  }
  async function move(index, direction) {
    const next = [...projects];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try {
      await apiRequest("/api/admin/projects/reorder", jsonOptions("PUT", { ids: next.map((item) => item._id) }));
      setProjects(next.map((item, order) => ({ ...item, order })));
    } catch (requestError) { setError(requestError.message); }
  }

  return (
    <div className="admin-form">
      <div className="admin-form-heading"><div><h2>Sample projects</h2><p>Add, edit, reorder, and show or hide fictional project cards.</p></div></div>
      {loaded && projects.length === 0 && <p className="admin-empty">No project cards yet. Add a title and summary, then upload the project PDF and thumbnail below.</p>}
      <div className="admin-list">
        {projects.map((project, index) => (
          <article className="admin-list-row" key={project._id}>
            <div><h3>{project.title}</h3><p>{project.visible ? "Visible" : "Hidden"}{project.pageCount ? ` · ${project.pageCount} pages · ${(project.fileSize / (1024 * 1024)).toFixed(2)} MB` : " · No PDF attached"}</p></div>
            <div className="row-actions">
              <button className="text-button" type="button" onClick={() => move(index, -1)} aria-label={`Move ${project.title} up`}>↑</button>
              <button className="text-button" type="button" onClick={() => move(index, 1)} aria-label={`Move ${project.title} down`}>↓</button>
              <button className="text-button" type="button" onClick={() => edit(project)}>Edit</button>
              <button className="text-button danger-text" type="button" onClick={() => remove(project)}>Delete</button>
            </div>
          </article>
        ))}
      </div>
      <form className="admin-subform" onSubmit={save}>
        <h3>{editing ? "Edit project" : "Add a project"}</h3>
        <div className="admin-form-grid">
          <Field label="Title" value={form.title} onChange={updateTitle} maxLength={160} required />
          <Field label="Card slug" value={form.slug} onChange={(slug) => setForm({ ...form, slug })} maxLength={180} required />
          <Field label="Problem" value={form.problem} onChange={(problem) => setForm({ ...form, problem })} multiline maxLength={300} required />
          <Field label="What I did" value={form.whatIDid} onChange={(whatIDid) => setForm({ ...form, whatIDid })} multiline maxLength={300} required />
          <Field label="Result" value={form.result} onChange={(result) => setForm({ ...form, result })} multiline maxLength={300} required />
        </div>
        <div className="admin-form-grid">
          <label className="admin-field"><span>Project PDF (10 MB max)</span><input type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] || null)} />{form.pdfFileId && <small>Existing project PDF attached</small>}</label>
          <label className="admin-field"><span>Project thumbnail image (1 MB max)</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setThumbnail(event.target.files?.[0] || null)} />{form.thumbnailFileId && <small>Existing thumbnail attached</small>}</label>
        </div>
        <label className="admin-checkbox"><input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} /><span>Show this card on the public site (requires a PDF and thumbnail)</span></label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {message && <p className="admin-success" role="status">{message}</p>}
        <div className="row-actions"><button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save project" : "Add project"}</button>{editing && <button className="text-button" type="button" onClick={() => { setEditing(""); setForm(emptyProject); setPdf(null); setThumbnail(null); }}>Cancel</button>}</div>
      </form>
    </div>
  );
}

function TestimonialsPanel() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyTestimonial);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function refresh() {
    const data = await apiRequest("/api/admin/testimonials");
    setItems(data.testimonials);
  }
  useEffect(() => { refresh().catch((requestError) => setError(requestError.message)); }, []);
  async function save(event) {
    event.preventDefault();
    setError("");
    try {
      if (editing) await apiRequest(`/api/admin/testimonials/${editing}`, jsonOptions("PUT", form));
      else await apiRequest("/api/admin/testimonials", jsonOptions("POST", form));
      await refresh();
      setForm(emptyTestimonial);
      setEditing("");
      setMessage("Testimonial saved.");
    } catch (requestError) { setError(requestError.message); }
  }
  async function remove(id) {
    if (!window.confirm("Delete this testimonial?")) return;
    try {
      await apiRequest(`/api/admin/testimonials/${id}`, { method: "DELETE" });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <div className="admin-form">
      <div className="admin-form-heading"><div><h2>Testimonials</h2><p>The public section stays hidden until at least one approved, real testimonial exists.</p></div></div>
      {!items.length && <p className="admin-empty">No testimonials have been added.</p>}
      <div className="admin-list">{items.map((item) => (
        <article className="admin-list-row" key={item._id}>
          <div><h3>{item.name} · {item.approved ? "Approved" : "Hidden"}</h3><p>{item.quote}</p></div>
          <div className="row-actions">
            <button className="text-button" type="button" onClick={() => { setEditing(item._id); setForm({ quote: item.quote, name: item.name, role: item.role, approved: item.approved }); }}>Edit</button>
            <button className="text-button danger-text" type="button" onClick={() => remove(item._id)}>Delete</button>
          </div>
        </article>
      ))}</div>
      <form className="admin-subform" onSubmit={save}>
        <h3>{editing ? "Edit testimonial" : "Add a testimonial"}</h3>
        <Field label="Quote" value={form.quote} onChange={(quote) => setForm({ ...form, quote })} multiline maxLength={1200} required />
        <div className="admin-form-grid"><Field label="Name" value={form.name} onChange={(name) => setForm({ ...form, name })} maxLength={120} required /><Field label="Role and company" value={form.role} onChange={(role) => setForm({ ...form, role })} maxLength={160} required /></div>
        <label className="admin-checkbox"><input type="checkbox" checked={form.approved} onChange={(event) => setForm({ ...form, approved: event.target.checked })} /><span>I confirm this is a real, approved testimonial that may be published.</span></label>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {message && <p className="admin-success" role="status">{message}</p>}
        <div className="row-actions"><button className="button" type="submit">{editing ? "Save testimonial" : "Add testimonial"}</button>{editing && <button className="text-button" type="button" onClick={() => { setEditing(""); setForm(emptyTestimonial); }}>Cancel</button>}</div>
      </form>
    </div>
  );
}

function MessagesPanel() {
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  async function refresh() {
    const data = await apiRequest("/api/admin/messages");
    setMessages(data.messages);
  }
  useEffect(() => { refresh().catch((requestError) => setError(requestError.message)); }, []);
  async function toggle(message) {
    try {
      await apiRequest(`/api/admin/messages/${message._id}`, jsonOptions("PATCH", { read: !message.read }));
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  }
  async function remove(message) {
    if (!window.confirm("Delete this message?")) return;
    try {
      await apiRequest(`/api/admin/messages/${message._id}`, { method: "DELETE" });
      await refresh();
    } catch (requestError) { setError(requestError.message); }
  }
  return (
    <div className="admin-form">
      <div className="admin-form-heading"><div><h2>Messages</h2><p>Contact form submissions are stored here.</p></div></div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!messages.length && <p className="admin-empty">There are no messages yet.</p>}
      <div className="admin-messages">{messages.map((message) => (
        <article className={`admin-message${message.read ? " is-read" : ""}`} key={message._id}>
          <div className="message-heading"><h3>{message.name}</h3><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time></div>
          <a href={`mailto:${message.email}`}>{message.email}</a>
          <p>{message.message}</p>
          <div className="row-actions"><button className="text-button" type="button" onClick={() => toggle(message)}>{message.read ? "Mark unread" : "Mark read"}</button><button className="text-button danger-text" type="button" onClick={() => remove(message)}>Delete</button></div>
        </article>
      ))}</div>
    </div>
  );
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

function StorageMeter() {
  const [storage, setStorage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    const result = await apiRequest("/api/admin/storage");
    setStorage(result.storage);
  }

  useEffect(() => {
    refresh().catch((requestError) => setError(requestError.message));
  }, []);

  async function cleanPendingFiles() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/api/admin/files/cleanup", { method: "POST" });
      await refresh();
      setMessage(`Removed ${result.cleanup.deletedCount} expired file(s).`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="admin-storage" aria-label="R2 storage usage">
      {storage
        ? <>
          <div className="admin-storage-label"><strong>R2 storage</strong><span>{formatBytes(storage.usedBytes)} / 10 GB ({storage.percentUsed.toFixed(2)}%)</span></div>
          <progress max="100" value={storage.percentUsed} aria-label={`${storage.percentUsed.toFixed(2)} percent of the R2 free storage allowance used`} />
          <small>{storage.fileCount} file records. Cleanup removes pending uploads older than 24 hours.</small>
        </>
        : <small>{error || "Loading R2 storage usage…"}</small>}
      <div className="admin-storage-actions">
        <button className="text-button" type="button" onClick={cleanPendingFiles} disabled={busy}>{busy ? "Cleaning…" : "Clean up pending files"}</button>
        {message && <small role="status">{message}</small>}
        {error && storage && <small className="admin-error" role="alert">{error}</small>}
      </div>
    </aside>
  );
}

function PasswordPanel() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/api/admin/password", jsonOptions("PUT", {
        currentPassword: form.get("currentPassword"),
        newPassword: form.get("newPassword")
      }));
      setMessage(result.message);
      formElement.reset();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }
  return (
    <form className="password-panel" onSubmit={submit}>
      <h2>Admin password</h2>
      <div className="admin-form-grid"><label className="admin-field"><span>Current password</span><input name="currentPassword" type="password" autoComplete="current-password" required /></label><label className="admin-field"><span>New password (12 characters minimum)</span><input name="newPassword" type="password" autoComplete="new-password" minLength="12" required /></label></div>
      {error && <p className="admin-error" role="alert">{error}</p>}{message && <p className="admin-success" role="status">{message}</p>}
      <button className="button" type="submit" disabled={busy}>{busy ? "Updating…" : "Change password"}</button>
    </form>
  );
}

export default function Admin() {
  const { admin, setAdmin, checking, error: sessionError, setError } = useAdminSession();
  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [settings, setSettings] = useState(null);
  const [settingsConfigured, setSettingsConfigured] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  useEffect(() => {
    if (!admin) return;
    apiRequest("/api/admin/settings")
      .then(({ settings: value, configured }) => {
        setSettings(value);
        setSettingsConfigured(configured);
      })
      .catch((requestError) => setSettingsError(requestError.message));
  }, [admin]);

  async function logout() {
    try {
      await apiRequest("/api/admin/logout", { method: "POST" });
      setAdmin(null);
      setSettings(null);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  if (checking) return <main className="content-state"><span className="spinner" />Checking admin session…</main>;
  if (!admin) return <Login onLogin={setAdmin} error={sessionError} setError={setError} />;

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div><p className="eyebrow">Portfolio control</p><h1>Admin</h1></div>
        <StorageMeter />
        <div className="admin-user"><span>{admin.email}</span><a className="text-link" href="/">View site</a><button type="button" className="text-button" onClick={logout}>Sign out</button></div>
      </header>
      <div className="admin-layout">
        <nav className="admin-tabs" aria-label="Admin sections">
          {tabs.map((tab) => <button type="button" className={tab === activeTab ? "active" : ""} onClick={() => setActiveTab(tab)} key={tab}>{tab}</button>)}
        </nav>
        <section className="admin-content">
          {!settingsConfigured && !settingsError && <div className="admin-empty" role="status">
            <strong>First-time setup</strong>
            <p>Start in Site settings and save your details. Add your headshot and intro video there; add each project PDF and thumbnail under Projects. Services and the remaining copy have their own sections.</p>
          </div>}
          {settingsError && <p className="admin-error" role="alert">{settingsError}</p>}
          {activeTab === "Site settings" && settings && <SettingsPanel initial={settings} onSave={(value) => { setSettings(value); setSettingsConfigured(true); }} />}
          {activeTab === "Services" && <ServicesPanel />}
          {activeTab === "How I work" && settings && <TextSettingsPanel initial={settings} onSave={setSettings} />}
          {activeTab === "Projects" && <ProjectsPanel />}
          {activeTab === "Testimonials" && <TestimonialsPanel />}
          {activeTab === "Messages" && <MessagesPanel />}
          {(activeTab === "Site settings" || activeTab === "How I work") && !settings && !settingsError && <p className="admin-empty">Loading settings…</p>}
          {settings && <PasswordPanel />}
        </section>
      </div>
    </main>
  );
}
