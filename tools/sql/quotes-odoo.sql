-- Migration Supabase pour l'envoi des devis vers Odoo. À appliquer AVANT de déployer le code. À lancer une seule fois, dans cet ordre.

-- 1. Colonnes (les lignes existantes prennent 'pending', corrigé à l'étape 3)
alter table quotes
  add column if not exists odoo_status text not null default 'pending'
    check (odoo_status in ('pending','sent','to_resend','rejected','legacy')),
  add column if not exists odoo_id bigint,
  add column if not exists odoo_error text,
  add column if not exists ip_hash text;

-- 2. Index pour les limites d'envois (par IP hachée et par e-mail)
create index if not exists quotes_ip_created on quotes (ip_hash, created_at desc);
create index if not exists quotes_email_created on quotes (email, created_at desc);

-- 3. Derniere ligne : les devis existants ne seront jamais renvoyés à Odoo
update quotes set odoo_status = 'legacy' where odoo_status = 'pending' and odoo_id is null;

-- Plus tard : lister les demandes à renvoyer
-- select id, created_at, name, email, items, odoo_error from quotes where odoo_status = 'to_resend' order by created_at;
