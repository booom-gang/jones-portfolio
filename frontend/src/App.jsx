import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { apiRequest, fetchPublicContent, jsonOptions, readCachedContent } from "./api.js";
import Admin from "./admin/Admin.jsx";

const iconPaths = {
  mail: "M3 6h18v12H3z M3 7l9 7 9-7",
  calendar: "M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4",
  plane: "M2 13l20-9-5 16-4-6-6-1z",
  notes: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4",
  search: "M10 4a6 6 0 100 12 6 6 0 000-12z M15 15l5 5",
  folder: "M3 6h6l2 2h10v11H3z"
};

function Icon({ name }) {
  return <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={iconPaths[name] || iconPaths.folder} /></svg>;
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
  return { data, loading, error, retry: load };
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

function SiteHeader({ name }) {
  const location = useLocation();
  const onHome = location.pathname === "/";
  const items = [["Services", "#services"], ["Projects", "#projects"], ["How I work", "#how"], ["Trial", "#offer"], ["About", "#about"]];
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="wordmark" to="/" aria-label={`${name}, home`}>{name}</Link>
        <nav className="main-nav" aria-label="Main navigation">
          {items.map(([label, hash]) => onHome
            ? <a href={hash} key={hash}>{label}</a>
            : <Link to={`/${hash}`} key={hash}>{label}</Link>)}
          <Link className="nav-contact" to="/#contact">Contact</Link>
          <Link className="nav-projects" to="/projects">All projects</Link>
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

function NairobiClock({ availability }) {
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
      <span>Available {availability.hours}, overlapping with {availability.overlap}.</span>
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

function ProjectCard({ project, compact = false }) {
  const pageSize = project.fileSize
    ? `${project.pageCount} ${project.pageCount === 1 ? "page" : "pages"} · ${(project.fileSize / (1024 * 1024)).toFixed(2)} MB`
    : "";
  return (
    <article className={`project-card${compact ? " project-card-compact" : ""}`}>
      <div className="project-image">
        {project.thumbnailUrl
          ? <img src={project.thumbnailUrl} alt={`${project.title} first-page preview`} loading="lazy" />
          : <div className="project-image-empty"><Icon name="folder" /><span>Preview coming soon</span></div>}
      </div>
      <div className="project-card-body">
        <div className="project-tags"><span className="tag">Sample project</span><span className="fictional-note">Fictional scenario</span></div>
        <h3>{project.title}</h3>
        <dl className="project-summary">
          <div><dt>Problem</dt><dd>{project.problem}</dd></div>
          <div><dt>What I did</dt><dd>{project.whatIDid}</dd></div>
          <div><dt>Result</dt><dd>{project.result}</dd></div>
        </dl>
        {!compact && pageSize && <p className="file-meta">{pageSize}</p>}
        <a
          className="button project-file-link"
          href={project.pdfUrl}
          target="_blank"
          rel="noopener"
          aria-label={`View full file for ${project.title}, opens in a new tab`}
        >
          View full file <span aria-hidden="true">↗</span>
        </a>
      </div>
    </article>
  );
}

function Services({ services }) {
  return (
    <div className="service-grid">
      {services.map((service) => (
        <article className="service-item" key={service._id || service.title}>
          <Icon name={service.icon} />
          <h3>{service.title}</h3>
          <p>{service.outcome}</p>
        </article>
      ))}
    </div>
  );
}

function ContactForm({ email }) {
  const [status, setStatus] = useState({ busy: false, error: "", message: "" });
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setStatus({ busy: true, error: "", message: "" });
    try {
      const result = await apiRequest("/api/contact", jsonOptions("POST", {
        name: formData.get("name"),
        email: formData.get("email"),
        message: formData.get("message"),
        companyWebsite: formData.get("companyWebsite")
      }));
      setStatus({ busy: false, error: "", message: result.message });
      form.reset();
    } catch (error) {
      setStatus({
        busy: false,
        error: error.message,
        message: error.messageSaved ? "Your message has been stored. Please email directly if it is urgent." : ""
      });
    }
  }
  return (
    <form className="contact-form" onSubmit={submit}>
      <label>Your name<input name="name" autoComplete="name" maxLength="120" required /></label>
      <label>Your email<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
      <label>How can I help?<textarea name="message" rows="5" maxLength="5000" required /></label>
      <label className="honeypot" aria-hidden="true" tabIndex="-1">Leave this field empty<input name="companyWebsite" tabIndex="-1" autoComplete="off" /></label>
      <button className="button" type="submit" disabled={status.busy}>{status.busy ? "Sending…" : "Send message"}</button>
      {status.message && <p className="form-success" role="status">{status.message}</p>}
      {status.error && <p className="form-error" role="alert">{status.error}</p>}
      {email && !email.startsWith("[") && <p className="form-note">Prefer email? <a href={`mailto:${email}`}>Write directly</a>.</p>}
    </form>
  );
}

function HomePage({ content, error, loading, retry }) {
  const { settings, services, projects, testimonials } = content || {};
  usePageMetadata(settings);
  if (!content) return <ContentState loading={loading} error={error} retry={retry} hasData={false} />;
  const videoUrl = safeVideoEmbed(settings.videoEmbedUrl);
  const mailto = settings.email && !settings.email.startsWith("[") ? `mailto:${settings.email}` : "#contact";
  return (
    <>
      <ContentState loading={loading} error={error} retry={retry} hasData />
      <SiteHeader name={settings.name} />
      <main>
        <section className="hero section-wrap" id="top">
          <div className="hero-copy">
            <p className="eyebrow">Executive support, thoughtfully handled</p>
            <h1>{settings.name}</h1>
            <p className="hero-position">{settings.positioning}</p>
            <div className="hero-actions">
              <a className="button" href={settings.booking && !settings.booking.startsWith("[") ? settings.booking : "#contact"} target={settings.booking?.startsWith("http") ? "_blank" : undefined} rel={settings.booking?.startsWith("http") ? "noopener" : undefined}>Book a call</a>
              <a className="button button-outline" href={mailto}>Email me</a>
            </div>
            <NairobiClock availability={settings.availability} />
          </div>
          <div className={`headshot${settings.headshotFileId ? " has-image" : ""}`}>
            {settings.headshotFileId
              ? <img src={`/api/files/${settings.headshotFileId}`} alt={`${settings.name} headshot`} />
              : <div className="headshot-placeholder"><span>Portrait</span><small>Add your headshot in the admin panel</small></div>}
          </div>
        </section>

        <section className="intro-video section-wrap" aria-labelledby="video-title">
          <div className="video-frame">
            {videoUrl
              ? <iframe src={videoUrl} title="Meet me in 60 seconds" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
              : settings.videoFileId
                ? <video controls preload="metadata" src={`/api/files/${settings.videoFileId}`} aria-label="Meet me in 60 seconds" />
              : <div className="video-placeholder"><span className="play-mark" aria-hidden="true">▶</span><span>Add an intro video in the admin panel</span></div>}
          </div>
          <p id="video-title" className="video-caption">Meet me in 60 seconds.</p>
        </section>

        <section className="section-wrap" id="services">
          <div className="section-heading"><h2>What I handle</h2><p>Practical support that keeps the details moving.</p></div>
          <Services services={services} />
        </section>

        <section className="project-preview section-band" id="projects">
          <div className="section-wrap">
            <div className="section-heading">
              <h2>Sample projects</h2>
              <p>Every example uses made-up people and companies. These are sample projects, not client work.</p>
            </div>
            <div className="project-grid">
              {projects.map((project) => <ProjectCard project={project} compact key={project._id} />)}
            </div>
            <div className="section-action"><Link className="button button-outline" to="/projects">See all projects</Link></div>
          </div>
        </section>

        <section className="section-wrap" id="how">
          <div className="section-heading"><h2>How I work</h2><p>Clear expectations, careful access, and steady follow-through.</p></div>
          <div className="work-columns">
            <div><h3>Getting started</h3><ol className="onboarding-list">{settings.onboardingSteps.map((step, index) => <li key={step}><span className="step-number">{index + 1}</span><span>{step}</span></li>)}</ol></div>
            <div><h3>Communication</h3><dl className="communication-list"><dt>Daily check-in</dt><dd>{settings.communication.daily}</dd><dt>Weekly summary</dt><dd>{settings.communication.weekly}</dd><dt>Response time</dt><dd>{settings.communication.responseTime}</dd></dl></div>
            <div><h3>Confidentiality</h3><ul className="plain-list">{settings.confidentiality.map((item) => <li key={item}>{item}</li>)}</ul><p className="nda-note">{settings.ndaText}</p><p className="template-note">This is a template for portfolio and learning use. It is not legal advice.</p></div>
          </div>
        </section>

        <section className="tools-band">
          <div className="section-wrap">
            <div className="section-heading"><h2>Tools I use</h2></div>
            <ul className="tools-list">{settings.tools.map((tool) => <li key={tool}>{tool}</li>)}</ul>
          </div>
        </section>

        <section className="section-wrap" id="offer">
          <div className="offer-panel">
            <div>
              <p className="eyebrow">A clear first step</p>
              <h2>{settings.offer.title}</h2>
              <p>{settings.offer.text}</p>
              <ul className="offer-includes">{settings.offer.includes.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <div className="offer-price">
              <strong>{settings.offer.price}</strong>
              <span>{settings.offer.slots}</span>
              <a className="button button-light" href={settings.booking && !settings.booking.startsWith("[") ? settings.booking : "#contact"}>Book a call</a>
            </div>
          </div>
        </section>

        {testimonials.length > 0 && (
          <section className="section-band" id="testimonials">
            <div className="section-wrap">
              <div className="section-heading"><h2>Kind words</h2></div>
              <div className="testimonial-grid">{testimonials.map((item) => <blockquote key={item._id}><p>“{item.quote}”</p><footer>{item.name}<span>{item.role}</span></footer></blockquote>)}</div>
            </div>
          </section>
        )}

        <section className="section-wrap about-section" id="about">
          <div className="section-heading"><h2>About me</h2></div>
          <p>{settings.about}</p>
        </section>

        <section className="contact-band" id="contact">
          <div className="section-wrap contact-layout">
            <div>
              <p className="eyebrow">Start a conversation</p>
              <h2>Let's talk</h2>
              <p>Tell me what would make your week easier.</p>
              <ul className="contact-links">
                <li><span>Email</span><a href={mailto}>{settings.email}</a></li>
                <li><span>LinkedIn</span><a href={settings.linkedin && !settings.linkedin.startsWith("[") ? settings.linkedin : "#contact"}>{settings.linkedin.startsWith("[") ? "Add LinkedIn profile" : "View profile"}</a></li>
                <li><span>Book a call</span><a href={settings.booking && !settings.booking.startsWith("[") ? settings.booking : "#contact"}>{settings.booking.startsWith("[") ? "Add booking link" : "Choose a time"}</a></li>
              </ul>
            </div>
            <ContactForm email={settings.email} />
          </div>
        </section>
      </main>
      <SiteFooter settings={settings} />
    </>
  );
}

function ProjectsPage({ content, error, loading, retry }) {
  const settings = content?.settings;
  usePageMetadata(settings, " | Projects");
  if (!content) return <ContentState loading={loading} error={error} retry={retry} hasData={false} />;
  return (
    <>
      <ContentState loading={loading} error={error} retry={retry} hasData />
      <SiteHeader name={settings.name} />
      <main className="section-wrap projects-page">
        <Link to="/#projects" className="text-link">← Back to the portfolio</Link>
        <div className="section-heading">
          <p className="eyebrow">Portfolio samples</p>
          <h1>Sample projects</h1>
          <p>Every example uses made-up people and companies. These are fictional scenarios, not client work.</p>
        </div>
        <div className="project-grid project-grid-full">
          {content.projects.map((project) => <ProjectCard project={project} key={project._id} />)}
        </div>
      </main>
      <SiteFooter settings={settings} />
    </>
  );
}

function SiteFooter({ settings }) {
  const year = new Date().getFullYear();
  const mailto = settings.email && !settings.email.startsWith("[") ? `mailto:${settings.email}` : "#contact";
  return (
    <footer className="site-footer">
      <div className="section-wrap footer-inner">
        <span>© {year} {settings.name}</span>
        <div><a href={mailto}>Email</a><Link to="/projects">Projects</Link><Link to="/#contact">Contact</Link></div>
      </div>
    </footer>
  );
}

export default function App() {
  const publicContent = usePublicContent();
  const location = useLocation();
  const routeKey = useMemo(() => `${location.pathname}${location.hash}`, [location.pathname, location.hash]);
  useEffect(() => {
    if (location.pathname === "/admin") return;
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1));
      window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    }
  }, [routeKey, publicContent.data]);

  return (
    <>
      <ScrollToHash />
      <Routes>
        <Route path="/" element={<HomePage {...publicContent} />} />
        <Route path="/projects" element={<ProjectsPage {...publicContent} />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<HomePage {...publicContent} />} />
      </Routes>
    </>
  );
}
