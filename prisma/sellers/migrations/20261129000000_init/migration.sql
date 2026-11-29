-- Réplica del esquema `public` del proyecto Supabase de sellers
-- (db/baseline/sellers/schema.sql, volcado el 2026-11-29).
-- Se omiten: grants a roles de Supabase, funciones/triggers (portados a la app)
-- y la llamada pg_net a la Edge Function sendPush (reemplazada por una cola).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE public.academy_courses (
    id text NOT NULL,
    title text,
    type text,
    url text,
    duration text,
    description text,
    questions jsonb,
    CONSTRAINT academy_courses_pkey PRIMARY KEY (id)
);

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    full_name text,
    email text,
    password text,
    role text DEFAULT 'SELLER'::text NOT NULL,
    tier text,
    tier_start_date timestamp with time zone,
    is_certified boolean DEFAULT false NOT NULL,
    wallet_balance numeric DEFAULT 0 NOT NULL,
    parent_id uuid,
    sede_asignada text,
    badges jsonb,
    avatar_url text,
    ruc text,
    terms_accepted_at timestamp with time zone,
    terms_version text,
    CONSTRAINT profiles_pkey PRIMARY KEY (id),
    CONSTRAINT profiles_email_key UNIQUE (email),
    CONSTRAINT profiles_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE TABLE public.inventory (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name text NOT NULL,
    description text,
    category text DEFAULT 'NFC'::text,
    stock_quantity integer DEFAULT 0 NOT NULL,
    unit_type text DEFAULT 'UNIDAD'::text,
    detail_packaging text,
    price numeric DEFAULT 0 NOT NULL,
    sede_id text DEFAULT 'sede-ec-1'::text,
    CONSTRAINT inventory_pkey PRIMARY KEY (id)
);

CREATE TABLE public.inventory_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    distributor_id uuid,
    items jsonb,
    status text DEFAULT 'PENDING'::text,
    notes text,
    CONSTRAINT inventory_requests_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_requests_distributor_id_fkey FOREIGN KEY (distributor_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    body text,
    url text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_pkey PRIMARY KEY (id),
    CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, created_at DESC);

CREATE TABLE public.payouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_id uuid NOT NULL,
    period text NOT NULL,
    concept text DEFAULT 'COMISIONES'::text NOT NULL,
    amount numeric(12,2) NOT NULL,
    status text DEFAULT 'PENDIENTE'::text NOT NULL,
    invoice_number text,
    paid_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payouts_pkey PRIMARY KEY (id),
    CONSTRAINT payouts_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT payouts_concept_check CHECK ((concept = ANY (ARRAY['COMISIONES'::text, 'BONO'::text, 'COMISIONES_BONO'::text]))),
    CONSTRAINT payouts_period_check CHECK ((period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text)),
    CONSTRAINT payouts_status_check CHECK ((status = ANY (ARRAY['PENDIENTE'::text, 'FACTURADA'::text, 'PAGADA'::text]))),
    CONSTRAINT payouts_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE INDEX payouts_seller_period_idx ON public.payouts USING btree (seller_id, period DESC);

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id),
    CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX push_subscriptions_user_endpoint_idx ON public.push_subscriptions USING btree (user_id, endpoint);
CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);

CREATE TABLE public.sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    seller_id uuid,
    plan_type text,
    amount numeric DEFAULT 0 NOT NULL,
    commission_earned numeric DEFAULT 0 NOT NULL,
    customer_name text,
    customer_phone text,
    customer_email text,
    customer_company text,
    customer_notes text,
    status text DEFAULT 'COMPLETED'::text,
    sede_id text,
    profile_type text DEFAULT 'ESTANDAR'::text,
    CONSTRAINT sales_pkey PRIMARY KEY (id),
    CONSTRAINT sales_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE TABLE public.sedes (
    id text DEFAULT ('sede-'::text || (gen_random_uuid())::text) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    nombre_sede text,
    pais text,
    CONSTRAINT sedes_pkey PRIMARY KEY (id)
);
