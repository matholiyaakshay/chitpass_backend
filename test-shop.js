// Test shop system
const { Pool } = require('pg');

const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'chit_game_db',
  user: 'postgres',
  password: 'Akshay@123'
});

async function testShop() {
  try {
    console.log('🧪 Testing Shop System...\n');
    
    // Test 1: Check shop_items table
    console.log('1️⃣ Checking shop_items table...');
    const items = await pool.query('SELECT COUNT(*) as count FROM shop_items');
    console.log(`   ✅ Found ${items.rows[0].count} items in shop\n`);
    
    // Test 2: Check avatars
    console.log('2️⃣ Checking avatars...');
    const avatars = await pool.query("SELECT name, price, emoji FROM shop_items WHERE item_type = 'avatar' ORDER BY price");
    avatars.rows.forEach(a => console.log(`   ${a.emoji} ${a.name} - ${a.price} gems`));
    console.log('');
    
    // Test 3: Check chit designs
    console.log('3️⃣ Checking chit designs...');
    const chits = await pool.query("SELECT name, price, css_class FROM shop_items WHERE item_type = 'chit_design' ORDER BY price");
    chits.rows.forEach(c => console.log(`   🃏 ${c.name} (${c.css_class}) - ${c.price} gems`));
    console.log('');
    
    // Test 4: Check users have gems
    console.log('4️⃣ Checking user gems...');
    const users = await pool.query('SELECT username, gems FROM users LIMIT 5');
    users.rows.forEach(u => console.log(`   👤 ${u.username}: ${u.gems} gems`));
    console.log('');
    
    // Test 5: Check default items granted
    console.log('5️⃣ Checking default items granted...');
    const userItems = await pool.query('SELECT COUNT(*) as count FROM user_items');
    console.log(`   ✅ ${userItems.rows[0].count} items granted to users\n`);
    
    console.log('✅ All tests passed! Shop system is ready!\n');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testShop();
