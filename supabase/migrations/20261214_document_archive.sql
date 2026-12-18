-- Apply this migration in the Supabase SQL editor before using the document archive.
-- The bucket is private; all reads and writes are restricted to workspace members.

create table if not exists public.archived_documents (
    id uuid primary key,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    document_type text not null check (document_type in ('invoice', 'delivery_note')),
    source_id uuid not null,
    invoice_number text not null,
    customer_name text not null,
    storage_path text not null unique,
    document_data jsonb,
    created_at timestamptz not null default now()
);

create index if not exists archived_documents_workspace_created_at_idx
    on public.archived_documents (workspace_id, created_at desc);
create index if not exists archived_documents_workspace_source_idx
    on public.archived_documents (workspace_id, source_id, document_type);

alter table public.archived_documents enable row level security;

drop policy if exists "Workspace members can read archived documents" on public.archived_documents;
create policy "Workspace members can read archived documents"
    on public.archived_documents for select to authenticated
    using (
        exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id = archived_documents.workspace_id
              and membership.user_id = auth.uid()
        )
    );

drop policy if exists "Workspace members can insert archived documents" on public.archived_documents;
create policy "Workspace members can insert archived documents"
    on public.archived_documents for insert to authenticated
    with check (
        exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id = archived_documents.workspace_id
              and membership.user_id = auth.uid()
        )
    );

drop policy if exists "Workspace members can update archived documents" on public.archived_documents;
create policy "Workspace members can update archived documents"
    on public.archived_documents for update to authenticated
    using (
        exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id = archived_documents.workspace_id
              and membership.user_id = auth.uid()
        )
    )
    with check (
        exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id = archived_documents.workspace_id
              and membership.user_id = auth.uid()
        )
    );

insert into storage.buckets (id, name, public)
values ('autoledger-document-archive', 'autoledger-document-archive', false)
on conflict (id) do update set public = false;

drop policy if exists "Workspace members can read archived PDFs" on storage.objects;
create policy "Workspace members can read archived PDFs"
    on storage.objects for select to authenticated
    using (
        bucket_id = 'autoledger-document-archive'
        and exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id::text = (storage.foldername(name))[1]
              and membership.user_id = auth.uid()
        )
    );

drop policy if exists "Workspace members can upload archived PDFs" on storage.objects;
create policy "Workspace members can upload archived PDFs"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'autoledger-document-archive'
        and exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id::text = (storage.foldername(name))[1]
              and membership.user_id = auth.uid()
        )
    );

drop policy if exists "Workspace members can update archived PDFs" on storage.objects;
create policy "Workspace members can update archived PDFs"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'autoledger-document-archive'
        and exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id::text = (storage.foldername(name))[1]
              and membership.user_id = auth.uid()
        )
    )
    with check (
        bucket_id = 'autoledger-document-archive'
        and exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id::text = (storage.foldername(name))[1]
              and membership.user_id = auth.uid()
        )
    );

drop policy if exists "Workspace members can remove archived PDFs" on storage.objects;
create policy "Workspace members can remove archived PDFs"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'autoledger-document-archive'
        and exists (
            select 1
            from public.workspace_memberships as membership
            where membership.workspace_id::text = (storage.foldername(name))[1]
              and membership.user_id = auth.uid()
        )
    );

do $$
begin
    alter publication supabase_realtime add table public.archived_documents;
exception
    when duplicate_object then null;
end
$$;
