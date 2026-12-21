-- =====================================================================
-- قاعدة بيانات تطبيق جودة المقهى
-- شغّل هذا الملف مرة واحدة في Supabase: SQL Editor > New query > Run
-- كل الجداول محمية بـ RLS، والقراءة والكتابة تتم فقط من خادم التطبيق
-- باستخدام SUPABASE_SERVICE_ROLE_KEY بعد التحقق من صلاحية المستخدم.
-- =====================================================================

-- ---------- الملفات الشخصية ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);

-- إنشاء ملف شخصي تلقائياً عند التسجيل
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- بيانات التطبيق ----------
-- التطبيق الأصلي يخزّن كل شيء كمجموعات (collections) من مستندات JSON.
-- نحفظها كما هي هنا: col = اسم المجموعة، id = رقم المستند، data = المحتوى.
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  cafe text generated always as (data->>'cafe') stored,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (col, id)
);
create index if not exists docs_updated_idx on public.docs (updated_at);
create index if not exists docs_cafe_idx on public.docs (cafe);
alter table public.docs enable row level security;
-- لا توجد سياسات: لا يمكن الوصول من المتصفح مباشرة، فقط من الخادم.

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = clock_timestamp(); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs
  for each row execute function public.touch_updated_at();

-- ---------- الباقات ----------
create table if not exists public.plans (
  id text primary key,
  name text not null,
  description text,
  price_halalas integer not null check (price_halalas >= 100), -- 100 هللة = 1 ريال
  months integer not null check (months > 0),
  active boolean not null default true,
  sort integer not null default 0
);
alter table public.plans enable row level security;

-- أسعار مبدئية، عدّلها من لوحة الإدارة
insert into public.plans (id, name, description, price_halalas, months, sort) values
  ('monthly', 'اشتراك شهري', 'كل خدمات التطبيق لمقهى واحد لمدة شهر', 19900, 1, 1),
  ('yearly',  'اشتراك سنوي', 'كل خدمات التطبيق لمقهى واحد لمدة سنة (شهرين مجاناً)', 199000, 12, 2)
on conflict (id) do nothing;

-- ---------- اشتراكات المقاهي ----------
create table if not exists public.cafe_subscriptions (
  cafe_id text primary key,
  plan_id text references public.plans(id),
  current_period_end timestamptz not null,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.cafe_subscriptions enable row level security;

-- ---------- المدفوعات ----------
create table if not exists public.payments (
  id uuid primary key,                -- نفس رقم الدفعة في ميسر (given_id)
  user_id uuid references auth.users(id) on delete set null,
  cafe_id text not null,
  plan_id text not null references public.plans(id),
  amount integer not null,            -- بالهللة
  currency text not null default 'SAR',
  status text not null default 'initiated', -- initiated / paid / failed
  months integer not null,
  raw jsonb,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payments_cafe_idx on public.payments (cafe_id);
alter table public.payments enable row level security;

-- ---------- تخزين الصور ----------
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

-- ---------- صلاحيات مفتاح الخادم ----------
-- Restore table access for the server key (Supabase no longer grants it automatically)
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.profiles to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
