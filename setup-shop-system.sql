-- ═══════════════════════════════════════════════════════════════
-- ChitPass Shop System - Database Migration
-- ═══════════════════════════════════════════════════════════════

-- Add gems column to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS gems INTEGER DEFAULT 0;

-- Create shop_items table
CREATE TABLE IF NOT EXISTS shop_items (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('avatar', 'chit_design')),
    price INTEGER NOT NULL DEFAULT 0,
    is_default BOOLEAN DEFAULT FALSE,
    emoji VARCHAR(10),
    css_class VARCHAR(50),
    rarity VARCHAR(20) DEFAULT 'common' CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create user_items table (purchased items) - NO FOREIGN KEY
CREATE TABLE IF NOT EXISTS user_items (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    item_id INTEGER NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
    purchased_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, item_id)
);

-- Create user_equipped table (currently equipped items) - NO FOREIGN KEY
CREATE TABLE IF NOT EXISTS user_equipped (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    item_type VARCHAR(20) NOT NULL CHECK (item_type IN ('avatar', 'chit_design')),
    item_id INTEGER NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
    equipped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, item_type)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_shop_items_type ON shop_items(item_type);
CREATE INDEX IF NOT EXISTS idx_user_items_user ON user_items(user_id);
CREATE INDEX IF NOT EXISTS idx_user_equipped_user ON user_equipped(user_id);

-- ═══════════════════════════════════════════════════════════════
-- Seed Data - Avatars
-- ═══════════════════════════════════════════════════════════════

-- Default Free Avatar
INSERT INTO shop_items (name, description, item_type, price, is_default, emoji, rarity)
VALUES 
('Default Avatar', 'Your starting avatar', 'avatar', 0, TRUE, '😊', 'common')
ON CONFLICT DO NOTHING;

-- Premium Avatars
INSERT INTO shop_items (name, description, item_type, price, is_default, emoji, rarity)
VALUES 
('Cool Dude', 'Looking cool with shades', 'avatar', 50, FALSE, '😎', 'common'),
('Fire Master', 'Bring the heat to the table', 'avatar', 80, FALSE, '🔥', 'rare'),
('Crown King', 'Rule the game like royalty', 'avatar', 120, FALSE, '👑', 'rare'),
('Star Player', 'Shine bright like a star', 'avatar', 100, FALSE, '⭐', 'rare'),
('Diamond Pro', 'Premium diamond status', 'avatar', 150, FALSE, '💎', 'epic'),
('Lightning Fast', 'Strike with speed', 'avatar', 130, FALSE, '⚡', 'epic'),
('Rocket Ace', 'Blast off to victory', 'avatar', 180, FALSE, '🚀', 'epic'),
('Trophy Winner', 'Champion of champions', 'avatar', 200, FALSE, '🏆', 'legendary')
ON CONFLICT DO NOTHING;

-- ═══════════════════════════════════════════════════════════════
-- Seed Data - Chit Designs
-- ═══════════════════════════════════════════════════════════════

-- Default Free Chit Design
INSERT INTO shop_items (name, description, item_type, price, is_default, css_class, rarity)
VALUES 
('Classic White', 'Traditional card design', 'chit_design', 0, TRUE, 'chit-classic', 'common')
ON CONFLICT DO NOTHING;

-- Premium Chit Designs
INSERT INTO shop_items (name, description, item_type, price, is_default, css_class, rarity)
VALUES 
('Golden Luxury', 'Shine with golden elegance', 'chit_design', 80, FALSE, 'chit-gold', 'rare'),
('Neon Glow', 'Electric neon vibes', 'chit_design', 100, FALSE, 'chit-neon', 'rare'),
('Wooden Classic', 'Rustic wood texture', 'chit_design', 90, FALSE, 'chit-wood', 'rare'),
('Diamond Sparkle', 'Dazzling diamond finish', 'chit_design', 150, FALSE, 'chit-diamond', 'epic'),
('Shadow Dark', 'Mysterious dark theme', 'chit_design', 120, FALSE, 'chit-shadow', 'epic'),
('Rainbow Pride', 'Colorful rainbow gradient', 'chit_design', 180, FALSE, 'chit-rainbow', 'legendary')
ON CONFLICT DO NOTHING;

-- ═══════════════════════════════════════════════════════════════
-- Grant Default Items to All Existing Users
-- ═══════════════════════════════════════════════════════════════

-- Grant default avatar to all users
INSERT INTO user_items (user_id, item_id)
SELECT u.id, si.id
FROM users u
CROSS JOIN shop_items si
WHERE si.item_type = 'avatar' AND si.is_default = TRUE
ON CONFLICT (user_id, item_id) DO NOTHING;

-- Grant default chit design to all users
INSERT INTO user_items (user_id, item_id)
SELECT u.id, si.id
FROM users u
CROSS JOIN shop_items si
WHERE si.item_type = 'chit_design' AND si.is_default = TRUE
ON CONFLICT (user_id, item_id) DO NOTHING;

-- Equip default avatar for all users
INSERT INTO user_equipped (user_id, item_type, item_id)
SELECT u.id, 'avatar', si.id
FROM users u
CROSS JOIN shop_items si
WHERE si.item_type = 'avatar' AND si.is_default = TRUE
ON CONFLICT (user_id, item_type) DO NOTHING;

-- Equip default chit design for all users
INSERT INTO user_equipped (user_id, item_type, item_id)
SELECT u.id, 'chit_design', si.id
FROM users u
CROSS JOIN shop_items si
WHERE si.item_type = 'chit_design' AND si.is_default = TRUE
ON CONFLICT (user_id, item_type) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════
-- Give all users 100 starting gems
-- ═══════════════════════════════════════════════════════════════

UPDATE users SET gems = 100 WHERE gems = 0;

-- ═══════════════════════════════════════════════════════════════
-- Verification Queries (Optional - for testing)
-- ═══════════════════════════════════════════════════════════════

-- SELECT * FROM shop_items ORDER BY item_type, price;
-- SELECT u.username, u.gems, COUNT(ui.id) as items_owned 
-- FROM users u 
-- LEFT JOIN user_items ui ON u.id = ui.user_id 
-- GROUP BY u.id;
