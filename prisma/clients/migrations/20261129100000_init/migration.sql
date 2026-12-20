-- Estructura del contexto "clients": réplica de las tablas del esquema `public` del
-- proyecto Supabase original (74 tablas, secuencias, defaults, constraints, FKs e
-- índices, en el mismo orden que el volcado).
-- No se incluyen funciones, triggers, políticas RLS, vistas ni grants: esa lógica
-- se reescribe en TypeScript (decisión del 2026-11-29).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- `auth.users` propio y mínimo: conserva los UUID y las 63 FKs que apuntan aquí.
-- Lo administra el módulo de autenticación del backend (antes, Supabase GoTrue).
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE auth.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    encrypted_password text,
    email_confirmed_at timestamp with time zone,
    last_sign_in_at timestamp with time zone,
    raw_app_meta_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    raw_user_meta_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_pkey PRIMARY KEY (id)
);
CREATE UNIQUE INDEX users_email_key ON auth.users USING btree (email);

-- ── public (generado desde el volcado del esquema) ─────────────────────

CREATE TABLE public.photo_galleries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    booking_id uuid,
    gallery_code text NOT NULL,
    pin text NOT NULL,
    client_name text NOT NULL,
    title text NOT NULL,
    note text,
    photos jsonb DEFAULT '[]'::jsonb NOT NULL,
    allow_download boolean DEFAULT true NOT NULL,
    download_url text,
    favorites_limit integer,
    favorites jsonb DEFAULT '[]'::jsonb NOT NULL,
    favorites_note text,
    favorites_sent_at timestamp with time zone,
    expires_at date,
    status text DEFAULT 'activa'::text NOT NULL,
    views integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT photo_galleries_favorites_limit_check CHECK (((favorites_limit IS NULL) OR ((favorites_limit >= 1) AND (favorites_limit <= 1000)))),
    CONSTRAINT photo_galleries_favs_arr CHECK ((jsonb_typeof(favorites) = 'array'::text)),
    CONSTRAINT photo_galleries_photos_max CHECK (((jsonb_typeof(photos) = 'array'::text) AND (jsonb_array_length(photos) <= 400))),
    CONSTRAINT photo_galleries_pin_check CHECK (((char_length(pin) >= 4) AND (char_length(pin) <= 16))),
    CONSTRAINT photo_galleries_status_check CHECK ((status = ANY (ARRAY['activa'::text, 'archivada'::text])))
);

ALTER TABLE ONLY public.photo_galleries REPLICA IDENTITY FULL;

CREATE TABLE public.admin_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_type text NOT NULL,
    actor_id uuid,
    actor_email text,
    actor_role text,
    target_user_id uuid,
    target_email text,
    target_username text,
    plan text,
    theme text,
    subscription_type text,
    campaign text,
    trial_days integer,
    location text,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    notified_at timestamp with time zone,
    CONSTRAINT admin_events_event_type_check CHECK ((event_type = ANY (ARRAY['profile_created'::text, 'profile_activated'::text, 'profile_deactivated'::text, 'plan_theme_changed'::text])))
);

CREATE TABLE public.admin_users (
    user_id uuid NOT NULL,
    email text,
    role text DEFAULT 'operator'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT admin_users_role_check CHECK ((role = ANY (ARRAY['super_admin'::text, 'operator'::text])))
);

CREATE TABLE public.appointment_reminder_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    kind text NOT NULL,
    target_date date NOT NULL,
    sent_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT appointment_reminder_log_kind_check CHECK ((kind = ANY (ARRAY['vispera'::text, 'dia'::text])))
);

CREATE TABLE public.barber_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    barber_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent integer DEFAULT 0 NOT NULL,
    notes text,
    benefits text,
    source text DEFAULT 'manual'::text NOT NULL,
    visits integer DEFAULT 1 NOT NULL,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    stamps integer DEFAULT 0 NOT NULL,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT barber_clients_discount_percent_check CHECK (((discount_percent >= 0) AND (discount_percent <= 100))),
    CONSTRAINT barber_clients_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text])))),
    CONSTRAINT barber_clients_source_check CHECK ((source = ANY (ARRAY['club_barber'::text, 'manual'::text])))
);

ALTER TABLE ONLY public.barber_clients REPLICA IDENTITY FULL;

CREATE TABLE public.barber_payment_secrets (
    profile_id uuid NOT NULL,
    payphone_token text,
    payphone_client_id text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.barber_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    barber_id uuid NOT NULL,
    staff_id uuid,
    staff_name text,
    service_name text,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    reservation_date date NOT NULL,
    reservation_time text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    confirmation_code text,
    member_code text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reminded_at timestamp with time zone,
    CONSTRAINT barber_reservations_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'completada'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.barber_reservations REPLICA IDENTITY FULL;

CREATE TABLE public.barber_staff (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    barber_id uuid NOT NULL,
    name text NOT NULL,
    role text,
    photo_url text,
    working_hours jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.barber_staff REPLICA IDENTITY FULL;

CREATE TABLE public.books_event_rsvps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    event_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    seats integer DEFAULT 1 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    status text DEFAULT 'confirmada'::text NOT NULL,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_event_rsvps_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'pagado'::text, 'gratis'::text]))),
    CONSTRAINT books_event_rsvps_seats_check CHECK (((seats >= 1) AND (seats <= 10))),
    CONSTRAINT books_event_rsvps_status_check CHECK ((status = ANY (ARRAY['confirmada'::text, 'asistio'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.books_event_rsvps REPLICA IDENTITY FULL;

CREATE TABLE public.books_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    kind text DEFAULT 'otro'::text NOT NULL,
    event_date date NOT NULL,
    start_time text,
    end_time text,
    location text,
    capacity integer,
    price numeric DEFAULT 0 NOT NULL,
    image_url text,
    host_name text,
    is_published boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_events_capacity_check CHECK (((capacity IS NULL) OR ((capacity >= 1) AND (capacity <= 5000)))),
    CONSTRAINT books_events_kind_check CHECK ((kind = ANY (ARRAY['presentacion'::text, 'firma'::text, 'club_lectura'::text, 'taller'::text, 'infantil'::text, 'otro'::text]))),
    CONSTRAINT books_events_price_check CHECK ((price >= (0)::numeric))
);

CREATE TABLE public.books_giftcards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    code text NOT NULL,
    amount numeric NOT NULL,
    balance numeric NOT NULL,
    buyer_name text,
    buyer_phone text,
    buyer_email text,
    recipient_name text,
    message text,
    status text DEFAULT 'pendiente'::text NOT NULL,
    uses jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_giftcards_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT books_giftcards_balance_check CHECK ((balance >= (0)::numeric)),
    CONSTRAINT books_giftcards_balance_chk CHECK ((balance <= amount)),
    CONSTRAINT books_giftcards_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'activa'::text, 'agotada'::text, 'anulada'::text])))
);

CREATE TABLE public.books_lists (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    name text NOT NULL,
    school text,
    grade text,
    description text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.books_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    tracking_code text NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    delivery_type text DEFAULT 'retiro'::text NOT NULL,
    delivery_address text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    items_count integer DEFAULT 0 NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    discount_amount numeric DEFAULT 0 NOT NULL,
    delivery_fee numeric DEFAULT 0 NOT NULL,
    gift_wrap boolean DEFAULT false NOT NULL,
    gift_wrap_fee numeric DEFAULT 0 NOT NULL,
    gift_message text,
    total numeric DEFAULT 0 NOT NULL,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    status text DEFAULT 'recibido'::text NOT NULL,
    notes text,
    member_code text,
    list_name text,
    admin_note text,
    stock_restored boolean DEFAULT false NOT NULL,
    sales_counted boolean DEFAULT false NOT NULL,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_orders_delivery_type_check CHECK ((delivery_type = ANY (ARRAY['retiro'::text, 'envio'::text]))),
    CONSTRAINT books_orders_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'pagado'::text]))),
    CONSTRAINT books_orders_status_check CHECK ((status = ANY (ARRAY['recibido'::text, 'preparando'::text, 'listo'::text, 'entregado'::text, 'cancelado'::text])))
);

ALTER TABLE ONLY public.books_orders REPLICA IDENTITY FULL;

CREATE TABLE public.books_readers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    member_code text NOT NULL,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    benefits text,
    interests text,
    notes text,
    source text DEFAULT 'manual'::text NOT NULL,
    orders_count integer DEFAULT 0 NOT NULL,
    total_spent numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_readers_discount_percent_check CHECK (((discount_percent >= (0)::numeric) AND (discount_percent <= (100)::numeric)))
);

ALTER TABLE ONLY public.books_readers REPLICA IDENTITY FULL;

CREATE TABLE public.books_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    tracking_code text NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    title_wanted text NOT NULL,
    author text,
    isbn text,
    qty integer DEFAULT 1 NOT NULL,
    notes text,
    status text DEFAULT 'recibido'::text NOT NULL,
    quoted_price numeric,
    eta_text text,
    admin_note text,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_requests_qty_check CHECK (((qty >= 1) AND (qty <= 50))),
    CONSTRAINT books_requests_quoted_price_check CHECK (((quoted_price IS NULL) OR (quoted_price >= (0)::numeric))),
    CONSTRAINT books_requests_status_check CHECK ((status = ANY (ARRAY['recibido'::text, 'buscando'::text, 'cotizado'::text, 'conseguido'::text, 'entregado'::text, 'no_disponible'::text, 'cancelado'::text])))
);

ALTER TABLE ONLY public.books_requests REPLICA IDENTITY FULL;

CREATE TABLE public.books_titles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    title text NOT NULL,
    subtitle text,
    author text,
    publisher text,
    isbn text,
    category text,
    book_format text DEFAULT 'tapa_blanda'::text NOT NULL,
    lang text DEFAULT 'Español'::text NOT NULL,
    pages integer,
    pub_year integer,
    release_date date,
    description text,
    cover_url text,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    price numeric DEFAULT 0 NOT NULL,
    original_price numeric,
    stock integer,
    book_condition text DEFAULT 'nuevo'::text NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    staff_note text,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    sold_count integer DEFAULT 0 NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT books_titles_book_condition_check CHECK ((book_condition = ANY (ARRAY['nuevo'::text, 'como_nuevo'::text, 'bueno'::text, 'aceptable'::text]))),
    CONSTRAINT books_titles_original_price_check CHECK (((original_price IS NULL) OR (original_price >= (0)::numeric))),
    CONSTRAINT books_titles_pages_check CHECK (((pages IS NULL) OR ((pages >= 1) AND (pages <= 20000)))),
    CONSTRAINT books_titles_price_check CHECK ((price >= (0)::numeric)),
    CONSTRAINT books_titles_pub_year_check CHECK (((pub_year IS NULL) OR ((pub_year >= 1000) AND (pub_year <= 2200)))),
    CONSTRAINT books_titles_stock_check CHECK (((stock IS NULL) OR (stock >= 0)))
);

CREATE TABLE public.books_waitlist (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shop_profile_id uuid NOT NULL,
    title_id uuid NOT NULL,
    customer_name text,
    customer_phone text,
    customer_email text,
    notified boolean DEFAULT false NOT NULL,
    notified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.books_waitlist REPLICA IDENTITY FULL;

CREATE TABLE public.chats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    participants uuid[] NOT NULL,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE public.client_errors (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    url text,
    component text,
    message text NOT NULL,
    stack text,
    error_type text DEFAULT 'render'::text NOT NULL,
    severity text DEFAULT 'error'::text NOT NULL,
    user_agent text,
    last_action text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    notified_at timestamp with time zone,
    CONSTRAINT client_errors_error_type_check CHECK ((error_type = ANY (ARRAY['render'::text, 'window'::text, 'promise'::text, 'manual'::text]))),
    CONSTRAINT client_errors_severity_check CHECK ((severity = ANY (ARRAY['info'::text, 'warning'::text, 'error'::text, 'critical'::text])))
);

CREATE TABLE public.ecom_appointments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_id uuid NOT NULL,
    staff_id uuid,
    staff_name text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    form_data jsonb DEFAULT '[]'::jsonb NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    appointment_date date NOT NULL,
    appointment_time text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    confirmation_code text,
    member_code text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reminded_at timestamp with time zone,
    CONSTRAINT ecom_appointments_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'completada'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.ecom_appointments REPLICA IDENTITY FULL;

CREATE TABLE public.ecom_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    notes text,
    benefits text,
    source text DEFAULT 'manual'::text NOT NULL,
    visits integer DEFAULT 0 NOT NULL,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT ecom_clients_discount_percent_check CHECK (((discount_percent >= (0)::numeric) AND (discount_percent <= (100)::numeric))),
    CONSTRAINT ecom_clients_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text])))),
    CONSTRAINT ecom_clients_source_check CHECK ((source = ANY (ARRAY['club_ecom'::text, 'pedido'::text, 'manual'::text])))
);

ALTER TABLE ONLY public.ecom_clients REPLICA IDENTITY FULL;

CREATE TABLE public.ecom_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_id uuid NOT NULL,
    customer_name text,
    customer_email text,
    customer_phone text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    total_price numeric DEFAULT 0 NOT NULL,
    channel text DEFAULT 'manual'::text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    city text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    member_code text,
    estimated_minutes integer,
    order_type text DEFAULT 'domicilio'::text,
    delivery_address text,
    delivery_fee numeric(10,2),
    payment_status text DEFAULT 'pendiente'::text
);

ALTER TABLE ONLY public.ecom_orders REPLICA IDENTITY FULL;

CREATE TABLE public.ecom_staff (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_id uuid NOT NULL,
    name text NOT NULL,
    role text,
    photo_url text,
    working_hours jsonb DEFAULT '[]'::jsonb NOT NULL,
    slot_minutes integer DEFAULT 30 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ecom_staff_slot_minutes_check CHECK (((slot_minutes >= 5) AND (slot_minutes <= 480)))
);

ALTER TABLE ONLY public.ecom_staff REPLICA IDENTITY FULL;

CREATE TABLE public.gastro_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent integer DEFAULT 0 NOT NULL,
    notes text,
    source text DEFAULT 'manual'::text NOT NULL,
    visits integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    member_code text,
    benefits text,
    billing_name text,
    billing_tax_id text,
    billing_email text,
    billing_address text,
    billing_full_name text,
    billing_phone text,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT gastro_clients_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text]))))
);

ALTER TABLE ONLY public.gastro_clients REPLICA IDENTITY FULL;

CREATE TABLE public.gastro_inventory (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid NOT NULL,
    name text NOT NULL,
    unit text DEFAULT 'unidad'::text NOT NULL,
    stock_qty numeric DEFAULT 0 NOT NULL,
    low_stock_threshold numeric DEFAULT 0 NOT NULL,
    cost_per_unit numeric DEFAULT 0 NOT NULL,
    supplier_name text,
    supplier_phone text,
    supplier_email text,
    supplier_status text DEFAULT 'ninguno'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.gastro_inventory REPLICA IDENTITY FULL;

CREATE TABLE public.gastro_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid NOT NULL,
    item_id uuid,
    item_name text,
    supplier_name text,
    supplier_phone text,
    qty numeric DEFAULT 0 NOT NULL,
    unit text,
    unit_cost numeric DEFAULT 0 NOT NULL,
    total_cost numeric DEFAULT 0 NOT NULL,
    status text DEFAULT 'contactado'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    received_at timestamp with time zone
);

ALTER TABLE ONLY public.gastro_purchases REPLICA IDENTITY FULL;

CREATE TABLE public.gastro_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    party_size integer DEFAULT 2 NOT NULL,
    reservation_date date NOT NULL,
    reservation_time text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    table_number text,
    notes text,
    member_code text,
    confirmation_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    preorder_items jsonb,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    reminded_at timestamp with time zone,
    points_awarded boolean DEFAULT false,
    CONSTRAINT gastro_reservations_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'sentada'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.gastro_reservations REPLICA IDENTITY FULL;

CREATE TABLE public.gym_bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    class_id uuid,
    class_name text NOT NULL,
    class_date date NOT NULL,
    start_time text,
    coach_name text,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    member_code text,
    status text DEFAULT 'reservada'::text NOT NULL,
    confirmation_code text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gym_bookings_status_check CHECK ((status = ANY (ARRAY['reservada'::text, 'asistio'::text, 'no_asistio'::text, 'cancelada'::text])))
);

ALTER TABLE ONLY public.gym_bookings REPLICA IDENTITY FULL;

CREATE TABLE public.gym_checkins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    member_id uuid NOT NULL,
    member_code text,
    checked_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.gym_classes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    day_of_week smallint NOT NULL,
    start_time text NOT NULL,
    end_time text,
    coach_id uuid,
    coach_name text,
    capacity integer,
    level text DEFAULT 'todos'::text NOT NULL,
    room text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gym_classes_capacity_check CHECK (((capacity IS NULL) OR (capacity > 0))),
    CONSTRAINT gym_classes_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6))),
    CONSTRAINT gym_classes_end_time_check CHECK (((end_time IS NULL) OR (end_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text))),
    CONSTRAINT gym_classes_level_check CHECK ((level = ANY (ARRAY['todos'::text, 'principiante'::text, 'intermedio'::text, 'avanzado'::text]))),
    CONSTRAINT gym_classes_start_time_check CHECK ((start_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text))
);

CREATE TABLE public.gym_coaches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    name text NOT NULL,
    specialty text,
    bio text,
    photo_url text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.gym_leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    tracking_code text NOT NULL,
    request_type text DEFAULT 'prueba'::text NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    plan_id uuid,
    plan_name text,
    preferred_date text,
    goal text,
    notes text,
    status text DEFAULT 'recibido'::text NOT NULL,
    admin_note text,
    member_code text,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gym_leads_request_type_check CHECK ((request_type = ANY (ARRAY['prueba'::text, 'inscripcion'::text, 'consulta'::text]))),
    CONSTRAINT gym_leads_status_check CHECK ((status = ANY (ARRAY['recibido'::text, 'contactado'::text, 'agendado'::text, 'inscrito'::text, 'cancelado'::text])))
);

ALTER TABLE ONLY public.gym_leads REPLICA IDENTITY FULL;

CREATE TABLE public.gym_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    member_code text NOT NULL,
    plan_id uuid,
    plan_name text,
    start_date date,
    end_date date,
    status text DEFAULT 'activo'::text NOT NULL,
    frozen_since date,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    benefits text,
    notes text,
    goal text,
    source text DEFAULT 'manual'::text NOT NULL,
    visits integer DEFAULT 0 NOT NULL,
    last_visit_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gym_members_discount_percent_check CHECK (((discount_percent >= (0)::numeric) AND (discount_percent <= (100)::numeric))),
    CONSTRAINT gym_members_status_check CHECK ((status = ANY (ARRAY['activo'::text, 'congelado'::text, 'baja'::text])))
);

ALTER TABLE ONLY public.gym_members REPLICA IDENTITY FULL;

CREATE TABLE public.gym_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gym_profile_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    price numeric DEFAULT 0 NOT NULL,
    compare_price numeric,
    billing_period text DEFAULT 'mes'::text NOT NULL,
    duration_days integer DEFAULT 30 NOT NULL,
    enrollment_fee numeric DEFAULT 0 NOT NULL,
    sessions_limit integer,
    features text[] DEFAULT '{}'::text[] NOT NULL,
    is_popular boolean DEFAULT false NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gym_plans_billing_period_check CHECK ((billing_period = ANY (ARRAY['dia'::text, 'semana'::text, 'mes'::text, 'trimestre'::text, 'semestre'::text, 'anio'::text]))),
    CONSTRAINT gym_plans_duration_days_check CHECK (((duration_days >= 1) AND (duration_days <= 3660))),
    CONSTRAINT gym_plans_enrollment_fee_check CHECK ((enrollment_fee >= (0)::numeric)),
    CONSTRAINT gym_plans_price_check CHECK ((price >= (0)::numeric))
);

CREATE TABLE public.hotel_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    room_id uuid,
    date_from date NOT NULL,
    date_to date NOT NULL,
    units_blocked integer,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_blocks_dates_chk CHECK ((date_to >= date_from)),
    CONSTRAINT hotel_blocks_units_blocked_check CHECK (((units_blocked IS NULL) OR (units_blocked > 0)))
);

CREATE TABLE public.hotel_bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    room_id uuid,
    room_name text,
    confirmation_code text NOT NULL,
    guest_name text NOT NULL,
    guest_phone text,
    guest_email text,
    adults integer DEFAULT 1 NOT NULL,
    children integer DEFAULT 0 NOT NULL,
    check_in date NOT NULL,
    check_out date NOT NULL,
    nights integer NOT NULL,
    rooms_count integer DEFAULT 1 NOT NULL,
    nightly_avg numeric DEFAULT 0 NOT NULL,
    rooms_subtotal numeric DEFAULT 0 NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    discount_amount numeric DEFAULT 0 NOT NULL,
    services jsonb DEFAULT '[]'::jsonb NOT NULL,
    services_total numeric DEFAULT 0 NOT NULL,
    tax_percent numeric DEFAULT 0 NOT NULL,
    tax_amount numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    deposit_required numeric DEFAULT 0 NOT NULL,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    special_requests text,
    arrival_time text,
    member_code text,
    admin_note text,
    stay_counted boolean DEFAULT false NOT NULL,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_bookings_dates_chk CHECK ((check_out > check_in)),
    CONSTRAINT hotel_bookings_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'deposito'::text, 'pagado'::text]))),
    CONSTRAINT hotel_bookings_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'en_casa'::text, 'completada'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.hotel_bookings REPLICA IDENTITY FULL;

CREATE TABLE public.hotel_guests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    country text,
    member_code text NOT NULL,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    benefits text,
    notes text,
    source text DEFAULT 'manual'::text NOT NULL,
    stays_count integer DEFAULT 0 NOT NULL,
    nights_total integer DEFAULT 0 NOT NULL,
    total_spent numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_guests_discount_percent_check CHECK (((discount_percent >= (0)::numeric) AND (discount_percent <= (100)::numeric)))
);

ALTER TABLE ONLY public.hotel_guests REPLICA IDENTITY FULL;

CREATE TABLE public.hotel_rates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    room_id uuid,
    name text NOT NULL,
    date_from date NOT NULL,
    date_to date NOT NULL,
    price_mode text DEFAULT 'porcentaje'::text NOT NULL,
    value numeric NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_rates_dates_chk CHECK ((date_to >= date_from)),
    CONSTRAINT hotel_rates_price_mode_check CHECK ((price_mode = ANY (ARRAY['fijo'::text, 'porcentaje'::text]))),
    CONSTRAINT hotel_rates_value_chk CHECK (((price_mode = 'porcentaje'::text) OR (value >= (0)::numeric)))
);

CREATE TABLE public.hotel_rooms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    category text,
    base_price numeric DEFAULT 0 NOT NULL,
    max_adults integer DEFAULT 2 NOT NULL,
    max_children integer DEFAULT 0 NOT NULL,
    beds text,
    size_m2 numeric,
    amenities text[] DEFAULT '{}'::text[] NOT NULL,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    units integer DEFAULT 1 NOT NULL,
    min_nights integer DEFAULT 1 NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_rooms_base_price_check CHECK ((base_price >= (0)::numeric)),
    CONSTRAINT hotel_rooms_max_adults_check CHECK (((max_adults >= 1) AND (max_adults <= 20))),
    CONSTRAINT hotel_rooms_max_children_check CHECK (((max_children >= 0) AND (max_children <= 20))),
    CONSTRAINT hotel_rooms_min_nights_check CHECK (((min_nights >= 1) AND (min_nights <= 60))),
    CONSTRAINT hotel_rooms_units_check CHECK (((units >= 1) AND (units <= 500)))
);

CREATE TABLE public.hotel_services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_profile_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    category text,
    image_url text,
    price numeric DEFAULT 0 NOT NULL,
    price_mode text DEFAULT 'por_reserva'::text NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hotel_services_price_check CHECK ((price >= (0)::numeric)),
    CONSTRAINT hotel_services_price_mode_check CHECK ((price_mode = ANY (ARRAY['por_reserva'::text, 'por_noche'::text, 'por_persona'::text, 'por_persona_noche'::text])))
);

CREATE TABLE public.koda_prospectos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    koda_envio_id uuid NOT NULL,
    koda_prospect_id uuid,
    koda_owner_email text,
    koda_owner_nombre text,
    busqueda_job_id uuid,
    busqueda_nombre text,
    user_id uuid,
    username text,
    theme text,
    rubro text,
    estado text DEFAULT 'borrador'::text NOT NULL,
    detalle text,
    email_real boolean DEFAULT false NOT NULL,
    whatsapp text,
    negocio jsonb NOT NULL,
    opt_out boolean DEFAULT false NOT NULL,
    wa_enviado_at timestamp with time zone,
    aceptado_at timestamp with time zone,
    trial_ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    clave text,
    relleno jsonb,
    nota_admin text,
    revisado_por uuid,
    revisado_at timestamp with time zone,
    wa_token text,
    wa_message_id text,
    wa_intentos integer DEFAULT 0 NOT NULL,
    wa_error text,
    wa_respuesta text,
    wa_respuesta_at timestamp with time zone,
    wa_credenciales_at timestamp with time zone,
    wa_recordatorio_at timestamp with time zone,
    wa_fin_aviso_at timestamp with time zone,
    suspendido_at timestamp with time zone,
    purgado_at timestamp with time zone,
    interes_at timestamp with time zone,
    lote_id uuid,
    lote_numero integer,
    lote_nombre text,
    CONSTRAINT koda_prospectos_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'aprobado'::text, 'wa_enviado'::text, 'aceptado'::text, 'declinado'::text, 'vencido'::text, 'descartado'::text, 'sin_plantilla'::text])))
);

CREATE TABLE public.koda_recursos_nicho (
    clave text NOT NULL,
    theme text NOT NULL,
    pack jsonb NOT NULL,
    nota text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.koda_rubro_plantilla (
    rubro text NOT NULL,
    theme text,
    nota text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "userId" uuid NOT NULL,
    name text,
    email text,
    phone text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    notes text
);

CREATE TABLE public.links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "userId" uuid NOT NULL,
    title text NOT NULL,
    url text NOT NULL,
    "isActive" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    icon text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "clickCount" integer DEFAULT 0
);

CREATE TABLE public.medical_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    member_code text NOT NULL,
    pet_name text,
    record_date date DEFAULT CURRENT_DATE NOT NULL,
    record_type text DEFAULT 'Consulta general'::text NOT NULL,
    diagnosis text,
    treatment text,
    medications text,
    next_visit_date date,
    vet_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.member_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    system text NOT NULL,
    client_id uuid NOT NULL,
    member_code text,
    product_id text,
    plan_name text NOT NULL,
    plan_period text NOT NULL,
    plan_total numeric(12,2) DEFAULT 0 NOT NULL,
    plan_paid numeric(12,2) DEFAULT 0 NOT NULL,
    installments_total integer DEFAULT 0 NOT NULL,
    installments_paid integer DEFAULT 0 NOT NULL,
    next_due_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT member_plans_plan_period_check CHECK ((plan_period = ANY (ARRAY['mensual'::text, 'anual'::text]))),
    CONSTRAINT member_plans_system_check CHECK ((system = ANY (ARRAY['gastro'::text, 'barber'::text, 'ecom'::text, 'realty'::text, 'sublima'::text, 'stage'::text])))
);

CREATE TABLE public.messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "chatId" uuid NOT NULL,
    "senderId" uuid NOT NULL,
    text text NOT NULL,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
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
    pushed_at timestamp with time zone
);

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    restaurant_id uuid,
    visitor_id uuid,
    visitor_email text,
    items jsonb DEFAULT '[]'::jsonb,
    order_type text,
    mesa_number text,
    pickup_time text,
    total_price numeric(10,2) DEFAULT 0.00,
    payment_status text DEFAULT 'pendiente'::text,
    status text DEFAULT 'pendiente'::text,
    verification_code text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    customer_name text,
    customer_phone text,
    delivery_address text,
    notes text,
    estimated_minutes integer,
    member_code text,
    needs_invoice boolean DEFAULT false,
    billing_name text,
    billing_tax_id text,
    billing_email text,
    billing_address text,
    billing_full_name text,
    billing_phone text,
    CONSTRAINT orders_order_type_check CHECK ((order_type = ANY (ARRAY['mesa'::text, 'delivery'::text, 'para_llevar'::text]))),
    CONSTRAINT orders_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'comprobante'::text, 'pagado'::text]))),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'preparando'::text, 'listo'::text, 'en_camino'::text, 'entregado'::text, 'completado'::text, 'cancelado'::text])))
);

ALTER TABLE ONLY public.orders REPLICA IDENTITY FULL;

CREATE TABLE public.payment_secrets (
    profile_id uuid NOT NULL,
    payphone_token text,
    payphone_client_id text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pending_testimonials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "userId" uuid NOT NULL,
    quote text NOT NULL,
    author text NOT NULL,
    "authorTitle" text,
    "authorImageURL" text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE public.petcare_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    member_code text NOT NULL,
    pet_name text,
    record_date date DEFAULT CURRENT_DATE NOT NULL,
    record_type text DEFAULT 'Consulta general'::text NOT NULL,
    diagnosis text,
    treatment text,
    medications text,
    next_visit_date date,
    vet_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.photo_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    date_from date NOT NULL,
    date_to date NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT photo_blocks_range_ok CHECK (((date_to >= date_from) AND (date_to <= (date_from + 366))))
);

CREATE TABLE public.photo_bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    package_id uuid,
    package_name text NOT NULL,
    package_kind text,
    session_date date NOT NULL,
    start_time text NOT NULL,
    end_time text NOT NULL,
    start_min integer DEFAULT 0 NOT NULL,
    end_min integer DEFAULT 0 NOT NULL,
    hours integer,
    full_day boolean DEFAULT false NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    location_kind text DEFAULT 'estudio'::text NOT NULL,
    location_text text,
    people integer,
    notes text,
    photographer_id uuid,
    photographer_name text,
    total numeric(10,2) DEFAULT 0 NOT NULL,
    deposit_required numeric(10,2) DEFAULT 0 NOT NULL,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    status text DEFAULT 'pendiente'::text NOT NULL,
    confirmation_code text NOT NULL,
    admin_note text,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reminded_at timestamp with time zone,
    CONSTRAINT photo_bookings_end_time_check CHECK ((end_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text)),
    CONSTRAINT photo_bookings_location_kind_check CHECK ((location_kind = ANY (ARRAY['estudio'::text, 'domicilio'::text, 'exterior'::text]))),
    CONSTRAINT photo_bookings_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'anticipo'::text, 'pagado'::text]))),
    CONSTRAINT photo_bookings_people_check CHECK (((people IS NULL) OR ((people >= 1) AND (people <= 500)))),
    CONSTRAINT photo_bookings_start_time_check CHECK ((start_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text)),
    CONSTRAINT photo_bookings_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'confirmada'::text, 'realizada'::text, 'entregada'::text, 'cancelada'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.photo_bookings REPLICA IDENTITY FULL;

CREATE TABLE public.photo_gallery_attempts (
    id bigint NOT NULL,
    photo_profile_id uuid NOT NULL,
    gallery_code text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE SEQUENCE public.photo_gallery_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.photo_gallery_attempts_id_seq OWNED BY public.photo_gallery_attempts.id;

CREATE TABLE public.photo_packages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'sesion'::text NOT NULL,
    description text,
    includes text[] DEFAULT '{}'::text[] NOT NULL,
    delivery_note text,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    price_prefix text,
    hourly boolean DEFAULT false NOT NULL,
    min_hours integer DEFAULT 1 NOT NULL,
    max_hours integer DEFAULT 8 NOT NULL,
    duration_min integer DEFAULT 60 NOT NULL,
    full_day boolean DEFAULT false NOT NULL,
    deposit_percent integer DEFAULT 0 NOT NULL,
    mode text DEFAULT 'reserva'::text NOT NULL,
    image_url text,
    is_featured boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT photo_packages_deposit_percent_check CHECK (((deposit_percent >= 0) AND (deposit_percent <= 100))),
    CONSTRAINT photo_packages_duration_min_check CHECK (((duration_min >= 15) AND (duration_min <= 1440))),
    CONSTRAINT photo_packages_hours_ok CHECK ((max_hours >= min_hours)),
    CONSTRAINT photo_packages_kind_check CHECK ((kind = ANY (ARRAY['sesion'::text, 'evento'::text, 'documentos'::text, 'impresion'::text, 'estudio'::text]))),
    CONSTRAINT photo_packages_max_hours_check CHECK (((max_hours >= 1) AND (max_hours <= 24))),
    CONSTRAINT photo_packages_min_hours_check CHECK ((min_hours >= 1)),
    CONSTRAINT photo_packages_mode_check CHECK ((mode = ANY (ARRAY['reserva'::text, 'cotizacion'::text, 'consulta'::text]))),
    CONSTRAINT photo_packages_price_check CHECK ((price >= (0)::numeric))
);

CREATE TABLE public.photo_quotes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    package_id uuid,
    package_name text,
    quote_code text NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    session_type text NOT NULL,
    event_date date,
    location_text text,
    people integer,
    budget text,
    details text,
    status text DEFAULT 'nueva'::text NOT NULL,
    quoted_total numeric(10,2),
    admin_note text,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT photo_quotes_people_check CHECK (((people IS NULL) OR ((people >= 1) AND (people <= 5000)))),
    CONSTRAINT photo_quotes_quoted_total_check CHECK (((quoted_total IS NULL) OR (quoted_total >= (0)::numeric))),
    CONSTRAINT photo_quotes_status_check CHECK ((status = ANY (ARRAY['nueva'::text, 'contactado'::text, 'cotizada'::text, 'aceptada'::text, 'descartada'::text])))
);

ALTER TABLE ONLY public.photo_quotes REPLICA IDENTITY FULL;

CREATE TABLE public.photo_team (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    name text NOT NULL,
    role text,
    bio text,
    photo_url text,
    instagram text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.photo_works (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    photo_profile_id uuid NOT NULL,
    title text NOT NULL,
    category text DEFAULT 'Otros'::text NOT NULL,
    description text,
    cover_url text,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    is_visible boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT photo_works_images_max CHECK ((cardinality(images) <= 80))
);

CREATE TABLE public.profile_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    event_type text NOT NULL,
    link_id uuid,
    device text,
    referrer text,
    visitor_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profile_events_device_check CHECK ((device = ANY (ARRAY['mobile'::text, 'desktop'::text]))),
    CONSTRAINT profile_events_event_type_check CHECK ((event_type = ANY (ARRAY['view'::text, 'click'::text])))
);

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    "displayName" text,
    username text,
    email text,
    bio text,
    "profilePhotoURL" text,
    "coverImageURL" text,
    "jobTitle" text,
    company text,
    "showSchedule" boolean DEFAULT false,
    "logoURL" text,
    "contactEmail" text,
    phone text,
    location text,
    locations jsonb,
    whatsapp text,
    plan text DEFAULT 'free'::text,
    "bookingLink" text,
    "sectionOrder" jsonb,
    "backgroundColor" text,
    "buttonColor" text,
    "buttonTextColor" text,
    "buttonStyle" text,
    "borderColor" text,
    "borderWidth" numeric,
    shadow text,
    "openingHours" jsonb,
    products jsonb,
    "galleryImageURLs" jsonb,
    "featuredVideoURL" text,
    "uploadedVideoURL" text,
    testimonials jsonb,
    "productsTextColor" text,
    "testimonialsTextColor" text,
    created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
    "darkMode" boolean DEFAULT false,
    theme text,
    "fontFamily" text,
    "galleryTitle" text,
    stamps integer DEFAULT 0,
    "socialMedia" jsonb DEFAULT '{}'::jsonb,
    "businessHours" jsonb DEFAULT '[]'::jsonb,
    "galleryMode" text DEFAULT 'grid'::text,
    albums jsonb DEFAULT '[]'::jsonb,
    "digitalFiles" jsonb DEFAULT '[]'::jsonb,
    faqs jsonb DEFAULT '[]'::jsonb,
    "aboutMe" text,
    "textColor" text DEFAULT '#ffffff'::text,
    "showCalendar" boolean DEFAULT false,
    "calendarWebhookUrl" text,
    "calendarServices" text[],
    "tableCount" integer DEFAULT 0,
    "paymentLink" text,
    "sectionVisibility" jsonb DEFAULT '{}'::jsonb,
    "videoOrientation" text DEFAULT 'horizontal'::text,
    "featuredVideos" jsonb DEFAULT '[]'::jsonb,
    is_active boolean DEFAULT true,
    delivery_fee numeric(10,2) DEFAULT 0,
    "reservationsEnabled" boolean DEFAULT false,
    "reservationSettings" jsonb,
    "clubName" text,
    "clubTagline" text,
    "stampsReward" text,
    specialty text,
    "socialProof" text,
    "emergencyPhone" text,
    "clinicServices" jsonb DEFAULT '[]'::jsonb,
    payment_gateways jsonb DEFAULT '[]'::jsonb,
    barber_products jsonb DEFAULT '[]'::jsonb,
    barber_gateways jsonb DEFAULT '{}'::jsonb,
    ecom_booking_form jsonb DEFAULT '[]'::jsonb,
    reminder_tz text,
    releases jsonb DEFAULT '[]'::jsonb,
    "tourDates" jsonb DEFAULT '[]'::jsonb,
    "allowRecordDownload" boolean DEFAULT false,
    gym_settings jsonb,
    hotel_settings jsonb,
    books_settings jsonb,
    stage_settings jsonb,
    photo_settings jsonb
);

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.realty_agents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agency_profile_id uuid NOT NULL,
    agent_username text NOT NULL,
    name text,
    phone_whatsapp text,
    nfc_tag_id text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.realty_agents REPLICA IDENTITY FULL;

CREATE TABLE public.realty_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agency_profile_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    notes text,
    benefits text,
    source text DEFAULT 'manual'::text NOT NULL,
    visits integer DEFAULT 0 NOT NULL,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT realty_clients_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text]))))
);

ALTER TABLE ONLY public.realty_clients REPLICA IDENTITY FULL;

CREATE TABLE public.realty_leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agency_profile_id uuid NOT NULL,
    agent_id uuid,
    client_name text,
    client_phone text,
    client_email text,
    budget_range text,
    payment_method text,
    property_id uuid,
    source_campaign text,
    status text DEFAULT 'nuevo'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    request_type text DEFAULT 'cotizacion'::text NOT NULL,
    tracking_code text,
    preferred_date text,
    member_code text,
    admin_note text,
    estimated_days integer,
    reminded_at timestamp with time zone
);

ALTER TABLE ONLY public.realty_leads REPLICA IDENTITY FULL;

CREATE TABLE public.realty_properties (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agency_profile_id uuid NOT NULL,
    title text NOT NULL,
    price numeric,
    location text,
    status text DEFAULT 'disponible'::text NOT NULL,
    description text,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    features jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT realty_properties_status_check CHECK ((status = ANY (ARRAY['pre_venta'::text, 'disponible'::text, 'reservado'::text, 'vendido'::text])))
);

ALTER TABLE ONLY public.realty_properties REPLICA IDENTITY FULL;

CREATE TABLE public.stage_class_bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stage_profile_id uuid NOT NULL,
    class_id uuid,
    class_name text NOT NULL,
    class_date date NOT NULL,
    start_time text,
    teacher_name text,
    customer_name text NOT NULL,
    customer_phone text,
    customer_email text,
    status text DEFAULT 'reservada'::text NOT NULL,
    confirmation_code text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stage_class_bookings_status_check CHECK ((status = ANY (ARRAY['reservada'::text, 'asistio'::text, 'no_asistio'::text, 'cancelada'::text])))
);

ALTER TABLE ONLY public.stage_class_bookings REPLICA IDENTITY FULL;

CREATE TABLE public.stage_classes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stage_profile_id uuid NOT NULL,
    name text NOT NULL,
    discipline text,
    description text,
    day_of_week smallint NOT NULL,
    start_time text NOT NULL,
    end_time text,
    teacher_name text,
    capacity integer,
    level text DEFAULT 'todos'::text NOT NULL,
    room text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stage_classes_capacity_check CHECK (((capacity IS NULL) OR (capacity > 0))),
    CONSTRAINT stage_classes_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6))),
    CONSTRAINT stage_classes_end_time_check CHECK (((end_time IS NULL) OR (end_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text))),
    CONSTRAINT stage_classes_level_check CHECK ((level = ANY (ARRAY['todos'::text, 'principiante'::text, 'intermedio'::text, 'avanzado'::text]))),
    CONSTRAINT stage_classes_start_time_check CHECK ((start_time ~ '^[0-2][0-9]:[0-5][0-9]$'::text))
);

CREATE TABLE public.stage_fans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    name text,
    email text,
    phone text,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    member_code text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent integer DEFAULT 0 NOT NULL,
    notes text,
    benefits text,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT stage_fans_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text]))))
);

ALTER TABLE ONLY public.stage_fans REPLICA IDENTITY FULL;

CREATE TABLE public.sublima_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    factory_profile_id uuid NOT NULL,
    name text,
    company text,
    client_type text DEFAULT 'persona'::text NOT NULL,
    email text,
    phone text,
    is_vip boolean DEFAULT false NOT NULL,
    discount_percent numeric DEFAULT 0 NOT NULL,
    notes text,
    benefits text,
    source text DEFAULT 'manual'::text NOT NULL,
    orders_count integer DEFAULT 0 NOT NULL,
    member_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    plan_product_id text,
    plan_name text,
    plan_period text,
    plan_total numeric(12,2),
    plan_paid numeric(12,2),
    installments_total integer,
    installments_paid integer,
    next_due_date date,
    plan_updated_at timestamp with time zone,
    plans_migrated_at timestamp with time zone,
    CONSTRAINT sublima_clients_plan_period_chk CHECK (((plan_period IS NULL) OR (plan_period = ANY (ARRAY['mensual'::text, 'anual'::text])))),
    CONSTRAINT sublima_clients_type_check CHECK ((client_type = ANY (ARRAY['persona'::text, 'empresa'::text, 'institucion'::text])))
);

ALTER TABLE ONLY public.sublima_clients REPLICA IDENTITY FULL;

CREATE TABLE public.sublima_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    factory_profile_id uuid NOT NULL,
    tracking_code text,
    request_type text DEFAULT 'mayorista'::text NOT NULL,
    client_name text,
    client_phone text,
    client_email text,
    client_company text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    other_items text,
    technique text,
    notes text,
    needed_date text,
    estimated_total numeric,
    quoted_total numeric,
    payment_status text DEFAULT 'pendiente'::text NOT NULL,
    status text DEFAULT 'recibido'::text NOT NULL,
    member_code text,
    admin_note text,
    source_campaign text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sublima_orders_payment_check CHECK ((payment_status = ANY (ARRAY['pendiente'::text, 'anticipo'::text, 'pagado'::text]))),
    CONSTRAINT sublima_orders_status_check CHECK ((status = ANY (ARRAY['recibido'::text, 'cotizado'::text, 'en_produccion'::text, 'listo'::text, 'entregado'::text, 'cancelado'::text])))
);

ALTER TABLE ONLY public.sublima_orders REPLICA IDENTITY FULL;

CREATE TABLE public.sublima_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    factory_profile_id uuid NOT NULL,
    name text NOT NULL,
    category text,
    description text,
    images text[] DEFAULT '{}'::text[] NOT NULL,
    base_price numeric,
    min_qty integer DEFAULT 1 NOT NULL,
    price_tiers jsonb DEFAULT '[]'::jsonb NOT NULL,
    techniques text[] DEFAULT '{}'::text[] NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    subscription_period text,
    subscription_installments integer,
    subscription_enabled boolean DEFAULT false NOT NULL,
    subscription_monthly_price numeric(12,2),
    subscription_annual_price numeric(12,2),
    subscription_monthly_installments integer,
    subscription_annual_installments integer,
    CONSTRAINT sublima_products_subscription_period_chk CHECK (((subscription_period IS NULL) OR (subscription_period = ANY (ARRAY['mensual'::text, 'anual'::text]))))
);

ALTER TABLE ONLY public.sublima_products REPLICA IDENTITY FULL;

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    account_status text DEFAULT 'trial'::text NOT NULL,
    plan_type text DEFAULT 'trial_6m'::text NOT NULL,
    trial_ends_at timestamp with time zone,
    source_campaign text,
    converted_at timestamp with time zone,
    converted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscriptions_account_status_check CHECK ((account_status = ANY (ARRAY['trial'::text, 'active'::text, 'expired'::text, 'cancelled'::text]))),
    CONSTRAINT subscriptions_plan_type_check CHECK ((plan_type = ANY (ARRAY['trial_6m'::text, 'mensual_pago'::text, 'anual_pago'::text])))
);

ALTER TABLE ONLY public.photo_gallery_attempts ALTER COLUMN id SET DEFAULT nextval('public.photo_gallery_attempts_id_seq'::regclass);

ALTER TABLE ONLY public.admin_events
    ADD CONSTRAINT admin_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.appointment_reminder_log
    ADD CONSTRAINT appointment_reminder_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.barber_clients
    ADD CONSTRAINT barber_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.barber_payment_secrets
    ADD CONSTRAINT barber_payment_secrets_pkey PRIMARY KEY (profile_id);

ALTER TABLE ONLY public.barber_reservations
    ADD CONSTRAINT barber_reservations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.barber_staff
    ADD CONSTRAINT barber_staff_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_event_rsvps
    ADD CONSTRAINT books_event_rsvps_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_events
    ADD CONSTRAINT books_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_giftcards
    ADD CONSTRAINT books_giftcards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_lists
    ADD CONSTRAINT books_lists_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_orders
    ADD CONSTRAINT books_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_readers
    ADD CONSTRAINT books_readers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_requests
    ADD CONSTRAINT books_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_titles
    ADD CONSTRAINT books_titles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.books_waitlist
    ADD CONSTRAINT books_waitlist_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.chats
    ADD CONSTRAINT chats_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.client_errors
    ADD CONSTRAINT client_errors_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecom_appointments
    ADD CONSTRAINT ecom_appointments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecom_clients
    ADD CONSTRAINT ecom_clients_member_code_key UNIQUE (member_code);

ALTER TABLE ONLY public.ecom_clients
    ADD CONSTRAINT ecom_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecom_orders
    ADD CONSTRAINT ecom_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecom_staff
    ADD CONSTRAINT ecom_staff_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gastro_clients
    ADD CONSTRAINT gastro_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gastro_inventory
    ADD CONSTRAINT gastro_inventory_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gastro_purchases
    ADD CONSTRAINT gastro_purchases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gastro_reservations
    ADD CONSTRAINT gastro_reservations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_bookings
    ADD CONSTRAINT gym_bookings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_checkins
    ADD CONSTRAINT gym_checkins_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT gym_classes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_coaches
    ADD CONSTRAINT gym_coaches_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_leads
    ADD CONSTRAINT gym_leads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_members
    ADD CONSTRAINT gym_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.gym_plans
    ADD CONSTRAINT gym_plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_blocks
    ADD CONSTRAINT hotel_blocks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_bookings
    ADD CONSTRAINT hotel_bookings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_guests
    ADD CONSTRAINT hotel_guests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_rates
    ADD CONSTRAINT hotel_rates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_rooms
    ADD CONSTRAINT hotel_rooms_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_services
    ADD CONSTRAINT hotel_services_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.koda_prospectos
    ADD CONSTRAINT koda_prospectos_koda_envio_id_key UNIQUE (koda_envio_id);

ALTER TABLE ONLY public.koda_prospectos
    ADD CONSTRAINT koda_prospectos_koda_prospect_id_key UNIQUE (koda_prospect_id);

ALTER TABLE ONLY public.koda_prospectos
    ADD CONSTRAINT koda_prospectos_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.koda_recursos_nicho
    ADD CONSTRAINT koda_recursos_nicho_pkey PRIMARY KEY (clave);

ALTER TABLE ONLY public.koda_rubro_plantilla
    ADD CONSTRAINT koda_rubro_plantilla_pkey PRIMARY KEY (rubro);

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.links
    ADD CONSTRAINT links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.medical_records
    ADD CONSTRAINT medical_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.member_plans
    ADD CONSTRAINT member_plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_secrets
    ADD CONSTRAINT payment_secrets_pkey PRIMARY KEY (profile_id);

ALTER TABLE ONLY public.pending_testimonials
    ADD CONSTRAINT pending_testimonials_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.petcare_records
    ADD CONSTRAINT petcare_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_blocks
    ADD CONSTRAINT photo_blocks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_bookings
    ADD CONSTRAINT photo_bookings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_galleries
    ADD CONSTRAINT photo_galleries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_gallery_attempts
    ADD CONSTRAINT photo_gallery_attempts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_packages
    ADD CONSTRAINT photo_packages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_quotes
    ADD CONSTRAINT photo_quotes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_team
    ADD CONSTRAINT photo_team_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_works
    ADD CONSTRAINT photo_works_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profile_events
    ADD CONSTRAINT profile_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_username_key UNIQUE (username);

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.realty_agents
    ADD CONSTRAINT realty_agents_agent_username_key UNIQUE (agent_username);

ALTER TABLE ONLY public.realty_agents
    ADD CONSTRAINT realty_agents_nfc_tag_id_key UNIQUE (nfc_tag_id);

ALTER TABLE ONLY public.realty_agents
    ADD CONSTRAINT realty_agents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.realty_clients
    ADD CONSTRAINT realty_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.realty_leads
    ADD CONSTRAINT realty_leads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.realty_properties
    ADD CONSTRAINT realty_properties_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stage_class_bookings
    ADD CONSTRAINT stage_class_bookings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stage_classes
    ADD CONSTRAINT stage_classes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stage_fans
    ADD CONSTRAINT stage_fans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sublima_clients
    ADD CONSTRAINT sublima_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sublima_orders
    ADD CONSTRAINT sublima_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sublima_products
    ADD CONSTRAINT sublima_products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_key UNIQUE (user_id);

CREATE INDEX admin_events_actor_idx ON public.admin_events USING btree (actor_id, created_at DESC);

CREATE INDEX admin_events_created_idx ON public.admin_events USING btree (created_at DESC);

CREATE INDEX admin_events_target_idx ON public.admin_events USING btree (target_user_id, created_at DESC);

CREATE INDEX admin_events_type_idx ON public.admin_events USING btree (event_type, created_at DESC);

CREATE UNIQUE INDEX appointment_reminder_log_key ON public.appointment_reminder_log USING btree (owner_id, kind, target_date);

CREATE INDEX barber_clients_barber_idx ON public.barber_clients USING btree (barber_id);

CREATE UNIQUE INDEX barber_clients_code_idx ON public.barber_clients USING btree (barber_id, member_code) WHERE (member_code IS NOT NULL);

CREATE INDEX barber_clients_email_idx ON public.barber_clients USING btree (barber_id, email);

CREATE INDEX barber_reservations_barber_idx ON public.barber_reservations USING btree (barber_id);

CREATE UNIQUE INDEX barber_reservations_code_idx ON public.barber_reservations USING btree (barber_id, confirmation_code) WHERE (confirmation_code IS NOT NULL);

CREATE INDEX barber_reservations_staff_date_idx ON public.barber_reservations USING btree (barber_id, staff_id, reservation_date);

CREATE INDEX barber_staff_barber_idx ON public.barber_staff USING btree (barber_id);

CREATE INDEX books_events_shop_idx ON public.books_events USING btree (shop_profile_id, event_date);

CREATE UNIQUE INDEX books_giftcards_code_idx ON public.books_giftcards USING btree (shop_profile_id, code);

CREATE INDEX books_lists_shop_idx ON public.books_lists USING btree (shop_profile_id, is_active, sort_order);

CREATE UNIQUE INDEX books_orders_code_idx ON public.books_orders USING btree (shop_profile_id, tracking_code);

CREATE INDEX books_orders_shop_idx ON public.books_orders USING btree (shop_profile_id, created_at DESC);

CREATE UNIQUE INDEX books_readers_code_idx ON public.books_readers USING btree (shop_profile_id, member_code);

CREATE UNIQUE INDEX books_requests_code_idx ON public.books_requests USING btree (shop_profile_id, tracking_code);

CREATE UNIQUE INDEX books_rsvps_code_idx ON public.books_event_rsvps USING btree (shop_profile_id, code);

CREATE INDEX books_rsvps_event_idx ON public.books_event_rsvps USING btree (event_id, status);

CREATE INDEX books_titles_isbn_idx ON public.books_titles USING btree (shop_profile_id, isbn);

CREATE INDEX books_titles_shop_idx ON public.books_titles USING btree (shop_profile_id, is_available, category);

CREATE INDEX books_waitlist_shop_idx ON public.books_waitlist USING btree (shop_profile_id, notified);

CREATE UNIQUE INDEX books_waitlist_uniq_idx ON public.books_waitlist USING btree (title_id, COALESCE(lower(customer_email), ''::text), COALESCE(customer_phone, ''::text));

CREATE INDEX client_errors_created_idx ON public.client_errors USING btree (created_at DESC);

CREATE INDEX client_errors_dedup_idx ON public.client_errors USING btree (COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), message, created_at DESC);

CREATE INDEX client_errors_sev_idx ON public.client_errors USING btree (severity, created_at DESC);

CREATE INDEX client_errors_user_idx ON public.client_errors USING btree (user_id, created_at DESC);

CREATE UNIQUE INDEX ecom_appointments_code_idx ON public.ecom_appointments USING btree (seller_id, confirmation_code) WHERE (confirmation_code IS NOT NULL);

CREATE UNIQUE INDEX ecom_appointments_no_overlap_idx ON public.ecom_appointments USING btree (seller_id, staff_id, appointment_date, appointment_time) WHERE (status = ANY (ARRAY['pendiente'::text, 'confirmada'::text]));

CREATE INDEX ecom_appointments_seller_idx ON public.ecom_appointments USING btree (seller_id);

CREATE INDEX ecom_appointments_staff_date_idx ON public.ecom_appointments USING btree (seller_id, staff_id, appointment_date);

CREATE INDEX ecom_clients_email_idx ON public.ecom_clients USING btree (seller_id, email);

CREATE INDEX ecom_clients_member_code_idx ON public.ecom_clients USING btree (member_code);

CREATE INDEX ecom_clients_phone_idx ON public.ecom_clients USING btree (seller_id, phone);

CREATE INDEX ecom_clients_seller_idx ON public.ecom_clients USING btree (seller_id, created_at DESC);

CREATE INDEX ecom_orders_seller_idx ON public.ecom_orders USING btree (seller_id, created_at DESC);

CREATE INDEX ecom_staff_seller_idx ON public.ecom_staff USING btree (seller_id);

CREATE INDEX gastro_clients_restaurant_idx ON public.gastro_clients USING btree (restaurant_id, created_at DESC);

CREATE INDEX gastro_inventory_restaurant_idx ON public.gastro_inventory USING btree (restaurant_id, name);

CREATE INDEX gastro_purchases_restaurant_idx ON public.gastro_purchases USING btree (restaurant_id, created_at DESC);

CREATE INDEX gastro_reservations_restaurant_idx ON public.gastro_reservations USING btree (restaurant_id, reservation_date, reservation_time);

CREATE INDEX gym_bookings_class_idx ON public.gym_bookings USING btree (class_id, class_date);

CREATE UNIQUE INDEX gym_bookings_code_idx ON public.gym_bookings USING btree (gym_profile_id, confirmation_code);

CREATE INDEX gym_bookings_date_idx ON public.gym_bookings USING btree (gym_profile_id, class_date);

CREATE INDEX gym_checkins_gym_idx ON public.gym_checkins USING btree (gym_profile_id, checked_at DESC);

CREATE INDEX gym_classes_gym_idx ON public.gym_classes USING btree (gym_profile_id, day_of_week, start_time);

CREATE INDEX gym_coaches_gym_idx ON public.gym_coaches USING btree (gym_profile_id, sort_order);

CREATE UNIQUE INDEX gym_leads_code_idx ON public.gym_leads USING btree (gym_profile_id, tracking_code);

CREATE INDEX gym_leads_gym_idx ON public.gym_leads USING btree (gym_profile_id, created_at DESC);

CREATE UNIQUE INDEX gym_members_code_idx ON public.gym_members USING btree (gym_profile_id, member_code);

CREATE INDEX gym_members_end_idx ON public.gym_members USING btree (gym_profile_id, end_date);

CREATE INDEX gym_plans_gym_idx ON public.gym_plans USING btree (gym_profile_id, sort_order);

CREATE INDEX hotel_blocks_hotel_idx ON public.hotel_blocks USING btree (hotel_profile_id, date_from, date_to);

CREATE UNIQUE INDEX hotel_bookings_code_idx ON public.hotel_bookings USING btree (hotel_profile_id, confirmation_code);

CREATE INDEX hotel_bookings_hotel_idx ON public.hotel_bookings USING btree (hotel_profile_id, check_in);

CREATE INDEX hotel_bookings_room_idx ON public.hotel_bookings USING btree (room_id, check_in, check_out);

CREATE UNIQUE INDEX hotel_guests_code_idx ON public.hotel_guests USING btree (hotel_profile_id, member_code);

CREATE INDEX hotel_rates_hotel_idx ON public.hotel_rates USING btree (hotel_profile_id, date_from, date_to);

CREATE INDEX hotel_rooms_hotel_idx ON public.hotel_rooms USING btree (hotel_profile_id, sort_order);

CREATE INDEX hotel_services_hotel_idx ON public.hotel_services USING btree (hotel_profile_id, sort_order);

CREATE INDEX koda_prospectos_busqueda_idx ON public.koda_prospectos USING btree (busqueda_job_id);

CREATE INDEX koda_prospectos_estado_idx ON public.koda_prospectos USING btree (estado);

CREATE INDEX koda_prospectos_lote_idx ON public.koda_prospectos USING btree (lote_id);

CREATE INDEX koda_prospectos_user_idx ON public.koda_prospectos USING btree (user_id);

CREATE INDEX koda_prospectos_wa_enviado_idx ON public.koda_prospectos USING btree (wa_enviado_at) WHERE (wa_enviado_at IS NOT NULL);

CREATE INDEX koda_prospectos_wa_msg_idx ON public.koda_prospectos USING btree (wa_message_id) WHERE (wa_message_id IS NOT NULL);

CREATE UNIQUE INDEX koda_prospectos_wa_token_idx ON public.koda_prospectos USING btree (wa_token) WHERE (wa_token IS NOT NULL);

CREATE INDEX koda_prospectos_whatsapp_idx ON public.koda_prospectos USING btree (whatsapp);

CREATE INDEX medical_records_member_code_idx ON public.medical_records USING btree (member_code);

CREATE INDEX medical_records_profile_id_idx ON public.medical_records USING btree (profile_id);

CREATE INDEX medical_records_record_date_idx ON public.medical_records USING btree (record_date DESC);

CREATE INDEX member_plans_client_idx ON public.member_plans USING btree (owner_id, system, client_id);

CREATE INDEX member_plans_code_idx ON public.member_plans USING btree (owner_id, system, member_code);

CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, created_at DESC);

CREATE INDEX pending_testimonials_user_idx ON public.pending_testimonials USING btree ("userId", created_at DESC);

CREATE INDEX petcare_records_member_code_idx ON public.petcare_records USING btree (member_code);

CREATE INDEX petcare_records_profile_id_idx ON public.petcare_records USING btree (profile_id);

CREATE INDEX petcare_records_record_date_idx ON public.petcare_records USING btree (record_date DESC);

CREATE INDEX photo_blocks_owner_idx ON public.photo_blocks USING btree (photo_profile_id, date_from);

CREATE UNIQUE INDEX photo_bookings_code_idx ON public.photo_bookings USING btree (photo_profile_id, confirmation_code);

CREATE INDEX photo_bookings_date_idx ON public.photo_bookings USING btree (photo_profile_id, session_date);

CREATE UNIQUE INDEX photo_galleries_code_idx ON public.photo_galleries USING btree (photo_profile_id, gallery_code);

CREATE INDEX photo_gallery_attempts_idx ON public.photo_gallery_attempts USING btree (photo_profile_id, gallery_code, created_at DESC);

CREATE INDEX photo_packages_owner_idx ON public.photo_packages USING btree (photo_profile_id, sort_order);

CREATE UNIQUE INDEX photo_quotes_code_idx ON public.photo_quotes USING btree (photo_profile_id, quote_code);

CREATE INDEX photo_quotes_owner_idx ON public.photo_quotes USING btree (photo_profile_id, created_at DESC);

CREATE INDEX photo_team_owner_idx ON public.photo_team USING btree (photo_profile_id, sort_order);

CREATE INDEX photo_works_owner_idx ON public.photo_works USING btree (photo_profile_id, sort_order);

CREATE INDEX profile_events_dedup_idx ON public.profile_events USING btree (profile_id, visitor_id, created_at DESC) WHERE (event_type = 'view'::text);

CREATE INDEX profile_events_link_idx ON public.profile_events USING btree (link_id) WHERE (link_id IS NOT NULL);

CREATE INDEX profile_events_owner_idx ON public.profile_events USING btree (profile_id, created_at DESC);

CREATE INDEX profile_events_type_idx ON public.profile_events USING btree (profile_id, event_type, created_at DESC);

CREATE UNIQUE INDEX push_subscriptions_user_endpoint_key ON public.push_subscriptions USING btree (user_id, endpoint);

CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);

CREATE INDEX realty_agents_agency_idx ON public.realty_agents USING btree (agency_profile_id);

CREATE INDEX realty_clients_agency_idx ON public.realty_clients USING btree (agency_profile_id, created_at DESC);

CREATE INDEX realty_clients_member_idx ON public.realty_clients USING btree (agency_profile_id, member_code);

CREATE INDEX realty_leads_agency_idx ON public.realty_leads USING btree (agency_profile_id, created_at DESC);

CREATE INDEX realty_leads_agent_idx ON public.realty_leads USING btree (agent_id);

CREATE INDEX realty_leads_tracking_idx ON public.realty_leads USING btree (agency_profile_id, tracking_code);

CREATE INDEX realty_properties_agency_idx ON public.realty_properties USING btree (agency_profile_id, created_at DESC);

CREATE INDEX stage_class_bookings_class_idx ON public.stage_class_bookings USING btree (class_id, class_date);

CREATE UNIQUE INDEX stage_class_bookings_code_idx ON public.stage_class_bookings USING btree (stage_profile_id, confirmation_code);

CREATE INDEX stage_class_bookings_date_idx ON public.stage_class_bookings USING btree (stage_profile_id, class_date);

CREATE INDEX stage_classes_owner_idx ON public.stage_classes USING btree (stage_profile_id, day_of_week, start_time);

CREATE INDEX stage_fans_email_idx ON public.stage_fans USING btree (profile_id, email);

CREATE UNIQUE INDEX stage_fans_member_code_idx ON public.stage_fans USING btree (profile_id, member_code) WHERE (member_code IS NOT NULL);

CREATE INDEX stage_fans_profile_idx ON public.stage_fans USING btree (profile_id, created_at DESC);

CREATE INDEX sublima_clients_factory_idx ON public.sublima_clients USING btree (factory_profile_id, created_at DESC);

CREATE INDEX sublima_clients_member_idx ON public.sublima_clients USING btree (factory_profile_id, member_code);

CREATE INDEX sublima_orders_factory_idx ON public.sublima_orders USING btree (factory_profile_id, created_at DESC);

CREATE INDEX sublima_orders_tracking_idx ON public.sublima_orders USING btree (factory_profile_id, tracking_code);

CREATE INDEX sublima_products_factory_idx ON public.sublima_products USING btree (factory_profile_id, created_at DESC);

CREATE INDEX subscriptions_status_idx ON public.subscriptions USING btree (account_status);

CREATE INDEX subscriptions_trial_ends_idx ON public.subscriptions USING btree (trial_ends_at);

CREATE INDEX subscriptions_user_idx ON public.subscriptions USING btree (user_id);

ALTER TABLE ONLY public.admin_events
    ADD CONSTRAINT admin_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.admin_events
    ADD CONSTRAINT admin_events_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.appointment_reminder_log
    ADD CONSTRAINT appointment_reminder_log_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.barber_clients
    ADD CONSTRAINT barber_clients_barber_id_fkey FOREIGN KEY (barber_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.barber_payment_secrets
    ADD CONSTRAINT barber_payment_secrets_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.barber_reservations
    ADD CONSTRAINT barber_reservations_barber_id_fkey FOREIGN KEY (barber_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.barber_reservations
    ADD CONSTRAINT barber_reservations_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.barber_staff(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.barber_staff
    ADD CONSTRAINT barber_staff_barber_id_fkey FOREIGN KEY (barber_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_event_rsvps
    ADD CONSTRAINT books_event_rsvps_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.books_events(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_event_rsvps
    ADD CONSTRAINT books_event_rsvps_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_events
    ADD CONSTRAINT books_events_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_giftcards
    ADD CONSTRAINT books_giftcards_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_lists
    ADD CONSTRAINT books_lists_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_orders
    ADD CONSTRAINT books_orders_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_readers
    ADD CONSTRAINT books_readers_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_requests
    ADD CONSTRAINT books_requests_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_titles
    ADD CONSTRAINT books_titles_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_waitlist
    ADD CONSTRAINT books_waitlist_shop_profile_id_fkey FOREIGN KEY (shop_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.books_waitlist
    ADD CONSTRAINT books_waitlist_title_id_fkey FOREIGN KEY (title_id) REFERENCES public.books_titles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.client_errors
    ADD CONSTRAINT client_errors_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.ecom_appointments
    ADD CONSTRAINT ecom_appointments_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ecom_appointments
    ADD CONSTRAINT ecom_appointments_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES public.ecom_staff(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.ecom_clients
    ADD CONSTRAINT ecom_clients_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ecom_orders
    ADD CONSTRAINT ecom_orders_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ecom_staff
    ADD CONSTRAINT ecom_staff_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gastro_clients
    ADD CONSTRAINT gastro_clients_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gastro_inventory
    ADD CONSTRAINT gastro_inventory_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gastro_purchases
    ADD CONSTRAINT gastro_purchases_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.gastro_inventory(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gastro_purchases
    ADD CONSTRAINT gastro_purchases_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gastro_reservations
    ADD CONSTRAINT gastro_reservations_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_bookings
    ADD CONSTRAINT gym_bookings_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.gym_classes(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gym_bookings
    ADD CONSTRAINT gym_bookings_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_checkins
    ADD CONSTRAINT gym_checkins_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_checkins
    ADD CONSTRAINT gym_checkins_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.gym_members(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT gym_classes_coach_id_fkey FOREIGN KEY (coach_id) REFERENCES public.gym_coaches(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT gym_classes_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_coaches
    ADD CONSTRAINT gym_coaches_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_leads
    ADD CONSTRAINT gym_leads_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_leads
    ADD CONSTRAINT gym_leads_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.gym_plans(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gym_members
    ADD CONSTRAINT gym_members_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.gym_members
    ADD CONSTRAINT gym_members_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.gym_plans(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.gym_plans
    ADD CONSTRAINT gym_plans_gym_profile_id_fkey FOREIGN KEY (gym_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_blocks
    ADD CONSTRAINT hotel_blocks_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_blocks
    ADD CONSTRAINT hotel_blocks_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.hotel_rooms(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_bookings
    ADD CONSTRAINT hotel_bookings_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_bookings
    ADD CONSTRAINT hotel_bookings_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.hotel_rooms(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.hotel_guests
    ADD CONSTRAINT hotel_guests_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_rates
    ADD CONSTRAINT hotel_rates_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_rates
    ADD CONSTRAINT hotel_rates_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.hotel_rooms(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_rooms
    ADD CONSTRAINT hotel_rooms_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_services
    ADD CONSTRAINT hotel_services_hotel_profile_id_fkey FOREIGN KEY (hotel_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.koda_prospectos
    ADD CONSTRAINT koda_prospectos_revisado_por_fkey FOREIGN KEY (revisado_por) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.koda_prospectos
    ADD CONSTRAINT koda_prospectos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT "leads_userId_fkey" FOREIGN KEY ("userId") REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.links
    ADD CONSTRAINT "links_userId_fkey" FOREIGN KEY ("userId") REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.medical_records
    ADD CONSTRAINT medical_records_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.member_plans
    ADD CONSTRAINT member_plans_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT "messages_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES public.chats(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_visitor_id_fkey FOREIGN KEY (visitor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.payment_secrets
    ADD CONSTRAINT payment_secrets_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.pending_testimonials
    ADD CONSTRAINT "pending_testimonials_userId_fkey" FOREIGN KEY ("userId") REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.petcare_records
    ADD CONSTRAINT petcare_records_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_blocks
    ADD CONSTRAINT photo_blocks_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_bookings
    ADD CONSTRAINT photo_bookings_package_id_fkey FOREIGN KEY (package_id) REFERENCES public.photo_packages(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.photo_bookings
    ADD CONSTRAINT photo_bookings_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_bookings
    ADD CONSTRAINT photo_bookings_photographer_id_fkey FOREIGN KEY (photographer_id) REFERENCES public.photo_team(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.photo_galleries
    ADD CONSTRAINT photo_galleries_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.photo_bookings(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.photo_galleries
    ADD CONSTRAINT photo_galleries_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_packages
    ADD CONSTRAINT photo_packages_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_quotes
    ADD CONSTRAINT photo_quotes_package_id_fkey FOREIGN KEY (package_id) REFERENCES public.photo_packages(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.photo_quotes
    ADD CONSTRAINT photo_quotes_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_team
    ADD CONSTRAINT photo_team_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_works
    ADD CONSTRAINT photo_works_photo_profile_id_fkey FOREIGN KEY (photo_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profile_events
    ADD CONSTRAINT profile_events_link_id_fkey FOREIGN KEY (link_id) REFERENCES public.links(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profile_events
    ADD CONSTRAINT profile_events_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.realty_agents
    ADD CONSTRAINT realty_agents_agency_profile_id_fkey FOREIGN KEY (agency_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.realty_clients
    ADD CONSTRAINT realty_clients_agency_profile_id_fkey FOREIGN KEY (agency_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.realty_leads
    ADD CONSTRAINT realty_leads_agency_profile_id_fkey FOREIGN KEY (agency_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.realty_leads
    ADD CONSTRAINT realty_leads_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.realty_agents(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.realty_leads
    ADD CONSTRAINT realty_leads_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.realty_properties(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.realty_properties
    ADD CONSTRAINT realty_properties_agency_profile_id_fkey FOREIGN KEY (agency_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stage_class_bookings
    ADD CONSTRAINT stage_class_bookings_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.stage_classes(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.stage_class_bookings
    ADD CONSTRAINT stage_class_bookings_stage_profile_id_fkey FOREIGN KEY (stage_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stage_classes
    ADD CONSTRAINT stage_classes_stage_profile_id_fkey FOREIGN KEY (stage_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stage_fans
    ADD CONSTRAINT stage_fans_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sublima_clients
    ADD CONSTRAINT sublima_clients_factory_profile_id_fkey FOREIGN KEY (factory_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sublima_orders
    ADD CONSTRAINT sublima_orders_factory_profile_id_fkey FOREIGN KEY (factory_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sublima_products
    ADD CONSTRAINT sublima_products_factory_profile_id_fkey FOREIGN KEY (factory_profile_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
