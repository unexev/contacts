-- A contact's partner history: free-text partner, optional link to a contact,
-- start and end dates (YYYY-MM-DD, no end = current partner).
CREATE TABLE IF NOT EXISTS contact_partnerships (
    user_id TEXT NOT NULL,
    partnership_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    partner_name TEXT NOT NULL,
    partner_contact_id TEXT,
    start_date TEXT,
    end_date TEXT,
    notes TEXT,
    updated_at BIGINT DEFAULT 0,
    deleted INT DEFAULT 0,
    PRIMARY KEY (user_id, contact_id, partnership_id)
);
CREATE INDEX IF NOT EXISTS idx_contact_partnerships_contact ON contact_partnerships(user_id, contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_partnerships_updated ON contact_partnerships(user_id, updated_at);
