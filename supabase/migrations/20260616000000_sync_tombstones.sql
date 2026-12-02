-- Phase 3: cloud sync hardening — tombstones + optimistic concurrency.
-- Additive/nullable only; existing rows keep working, RLS preserved.
alter table public.notely_documents
  add column if not exists version integer not null default 1,
  add column if not exists deleted_at timestamptz null;

create index if not exists notely_documents_group_deleted
  on public.notely_documents(group_id, deleted_at);
