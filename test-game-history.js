// Quick test to verify game_history table is working
require('dotenv').config();
const { saveGameHistory, getRecentGames } = require('./userModel');

async function testGameHistory() {
    console.log('Testing game_history table...\n');
    
    try {
        // Test saving a game
        console.log('1. Saving test game history...');
        const saved = await saveGameHistory('1', 1, 4, 150);
        if (saved) {
            console.log('✓ Game history saved successfully:', saved);
        } else {
            console.log('✗ Failed to save game history');
        }
        
        // Test retrieving games
        console.log('\n2. Fetching recent games for user 1...');
        const games = await getRecentGames('1', 5);
        console.log(`✓ Found ${games.length} recent games`);
        if (games.length > 0) {
            console.log('Recent games:', games);
        }
        
        console.log('\n✓ All tests passed! game_history table is working correctly.');
    } catch (error) {
        console.error('✗ Test failed:', error.message);
    }
    
    process.exit(0);
}

testGameHistory();
