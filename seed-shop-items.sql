-- ═══════════════════════════════════════════════════════════════
-- SEED SHOP ITEMS - Run this ONCE to populate the shop
-- ═══════════════════════════════════════════════════════════════

BEGIN;

-- Clear existing items (optional, remove if you want to keep existing data)
-- DELETE FROM shop_items;

-- Insert Avatars
INSERT INTO shop_items (name, description, price_gems, item_type, emoji, is_active) VALUES
('Happy Face', 'Classic happy avatar', 0, 'avatar', '😊', true),
('Cool Sunglasses', 'Look cool with shades', 50, 'avatar', '😎', true),
('Party', 'Party time!', 75, 'avatar', '🥳', true),
('Fire', 'On fire!', 100, 'avatar', '🔥', true),
('Star', 'You''re a star!', 100, 'avatar', '⭐', true),
('Heart Eyes', 'Love it!', 125, 'avatar', '😍', true),
('Thinking', 'Strategic mind', 150, 'avatar', '🤔', true),
('Ninja', 'Stealth mode', 200, 'avatar', '🥷', true),
('Robot', 'Beep boop', 250, 'avatar', '🤖', true),
('Alien', 'Out of this world', 300, 'avatar', '👽', true),
('Crown', 'Royalty', 350, 'avatar', '👑', true),
('Diamond', 'Precious gem', 500, 'avatar', '💎', true)
ON CONFLICT DO NOTHING;

-- Insert Chit Designs
INSERT INTO shop_items (name, description, price_gems, item_type, css_class, is_active) VALUES
('Classic', 'Traditional card design', 0, 'chit_design', 'chit-classic', true),
('Gold', 'Luxurious golden cards', 100, 'chit_design', 'chit-gold', true),
('Neon', 'Glowing neon effect', 150, 'chit_design', 'chit-neon', true),
('Rainbow', 'Colorful rainbow style', 200, 'chit_design', 'chit-rainbow', true),
('Ice', 'Cool icy theme', 250, 'chit_design', 'chit-ice', true),
('Fire', 'Blazing hot cards', 250, 'chit_design', 'chit-fire', true),
('Galaxy', 'Cosmic space theme', 300, 'chit_design', 'chit-galaxy', true),
('Diamond', 'Sparkling gems', 400, 'chit_design', 'chit-diamond', true),
('Shadow', 'Dark mysterious cards', 350, 'chit_design', 'chit-shadow', true),
('Holographic', 'Holographic shine', 500, 'chit_design', 'chit-holo', true)
ON CONFLICT DO NOTHING;

COMMIT;

-- Verify items inserted
SELECT item_type, COUNT(*) as count FROM shop_items GROUP BY item_type;
SELECT 'Total shop items:', COUNT(*) FROM shop_items;
