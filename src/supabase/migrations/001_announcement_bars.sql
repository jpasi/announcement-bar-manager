-- Announcement Bar Manager — Database Schema (Jordan / Dev B: Performance-optimized)
-- Stack: Supabase PostgreSQL with RLS

-- =============================================================================
-- SHOPS TABLE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.shops (
    shop_domain TEXT PRIMARY KEY,
    access_token TEXT NOT NULL DEFAULT '',
    installed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for quick lookups of active shops
CREATE INDEX IF NOT EXISTS idx_shops_is_active
    ON public.shops (is_active)
    WHERE is_active = TRUE;

-- =============================================================================
-- ANNOUNCEMENT BARS TABLE
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.announcement_bars (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_domain TEXT NOT NULL REFERENCES public.shops(shop_domain) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    background_color TEXT NOT NULL DEFAULT '#000000',
    text_color TEXT NOT NULL DEFAULT '#FFFFFF',
    link_url TEXT,
    link_text TEXT,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    position TEXT NOT NULL DEFAULT 'top' CHECK (position IN ('top', 'bottom')),
    is_sticky BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- OPTIMIZED INDEXES
-- =============================================================================

-- Composite index: the primary query pattern is "get all active bars for a shop
-- within the current date range". This composite index covers that query path
-- without requiring a table scan.
CREATE INDEX IF NOT EXISTS idx_bars_shop_active_schedule
    ON public.announcement_bars (shop_domain, is_active, start_date, end_date)
    WHERE is_active = TRUE;

-- Partial index for active bars only — smaller index, faster scans for the
-- storefront API which only ever queries active bars.
CREATE INDEX IF NOT EXISTS idx_bars_active_only
    ON public.announcement_bars (shop_domain, created_at)
    WHERE is_active = TRUE;

-- Index for listing all bars by shop (admin panel), sorted by most recent
CREATE INDEX IF NOT EXISTS idx_bars_shop_updated
    ON public.announcement_bars (shop_domain, updated_at DESC);

-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================

-- Enable RLS on both tables
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_bars ENABLE ROW LEVEL SECURITY;

-- Service role can do everything (our backend uses service role key)
CREATE POLICY "Service role full access on shops"
    ON public.shops
    FOR ALL
    USING (TRUE)
    WITH CHECK (TRUE);

CREATE POLICY "Service role full access on bars"
    ON public.announcement_bars
    FOR ALL
    USING (TRUE)
    WITH CHECK (TRUE);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

-- Auto-update the updated_at column on row modification
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_updated_at_shops
    BEFORE UPDATE ON public.shops
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER set_updated_at_bars
    BEFORE UPDATE ON public.announcement_bars
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================================================
-- CONSTRAINTS
-- =============================================================================

-- Ensure end_date is after start_date when both are set
ALTER TABLE public.announcement_bars
    ADD CONSTRAINT chk_date_range
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date > start_date);

-- Limit text length at DB level as a safety net
ALTER TABLE public.announcement_bars
    ADD CONSTRAINT chk_title_length CHECK (char_length(title) <= 200);

ALTER TABLE public.announcement_bars
    ADD CONSTRAINT chk_text_length CHECK (char_length(text) <= 500);
