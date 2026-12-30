create table public.settings (
  key text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.services (
  id text primary key check (id ~ '^[0-9a-f]{24}$'),
  title text not null check (char_length(title) between 1 and 120),
  outcome text not null check (char_length(outcome) between 1 and 300),
  icon text not null default 'folder' check (icon in ('mail', 'calendar', 'plane', 'notes', 'search', 'folder')),
  order_index integer not null default 0 check (order_index >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id text primary key check (id ~ '^[0-9a-f]{24}$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 180),
  title text not null check (char_length(title) between 1 and 160),
  problem text not null check (char_length(problem) between 1 and 300),
  what_i_did text not null check (char_length(what_i_did) between 1 and 300),
  result text not null check (char_length(result) between 1 and 300),
  pdf_file_id text,
  thumbnail_file_id text,
  page_count integer check (page_count is null or page_count > 0),
  file_size bigint check (file_size is null or file_size > 0),
  visible boolean not null default false,
  order_index integer not null default 0 check (order_index >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not visible or (pdf_file_id is not null and thumbnail_file_id is not null))
);

create table public.testimonials (
  id text primary key check (id ~ '^[0-9a-f]{24}$'),
  quote text not null check (char_length(quote) between 1 and 1200),
  name text not null check (char_length(name) between 1 and 120),
  role text not null check (char_length(role) between 1 and 160),
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id text primary key check (id ~ '^[0-9a-f]{24}$'),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 1 and 254),
  message text not null check (char_length(message) between 1 and 5000),
  read boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stored_files (
  id text primary key check (id ~ '^[0-9a-f]{24}$'),
  object_key text not null unique,
  filename text not null check (char_length(filename) between 1 and 120),
  length bigint not null check (length > 0),
  thumbnail_key text,
  thumbnail_length bigint not null default 0 check (thumbnail_length >= 0),
  storage_provider text not null check (storage_provider in ('supabase', 'r2')),
  status text not null default 'pending' check (status in ('pending', 'attached')),
  upload_complete boolean not null default true,
  operation_lock_until timestamptz,
  metadata jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects
  add constraint projects_pdf_file_id_fkey
  foreign key (pdf_file_id) references public.stored_files(id) on delete set null;

alter table public.projects
  add constraint projects_thumbnail_file_id_fkey
  foreign key (thumbnail_file_id) references public.stored_files(id) on delete set null;

create table public.app_updates (
  version_code integer primary key check (version_code > 0),
  version_name text not null,
  release_notes text not null default '',
  force_update boolean not null default false,
  apk_file_id text references public.stored_files(id) on delete set null,
  apk_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admin_credentials (
  id text primary key default 'main' check (id = 'main'),
  email text not null,
  password_hash text not null,
  failed_login_attempts integer not null default 0 check (failed_login_attempts >= 0),
  lock_until timestamptz,
  last_login_at timestamptz,
  updated_at timestamptz not null default now()
);

create index projects_visible_order_idx on public.projects (visible, order_index);
create index services_order_idx on public.services (order_index);
create index testimonials_approved_created_idx on public.testimonials (approved, created_at desc);
create index messages_created_idx on public.messages (created_at desc);
create index stored_files_status_idx on public.stored_files (status, created_at);

alter table public.settings enable row level security;
alter table public.services enable row level security;
alter table public.projects enable row level security;
alter table public.testimonials enable row level security;
alter table public.messages enable row level security;
alter table public.stored_files enable row level security;
alter table public.app_updates enable row level security;
alter table public.admin_credentials enable row level security;

revoke all on public.settings, public.services, public.projects, public.testimonials,
  public.messages, public.stored_files, public.app_updates, public.admin_credentials
  from anon, authenticated;
grant all on public.settings, public.services, public.projects, public.testimonials,
  public.messages, public.stored_files, public.app_updates, public.admin_credentials
  to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portfolio-assets',
  'portfolio-assets',
  false,
  26214400,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
