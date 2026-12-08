// Test script to directly test userModel
// Clear require cache first
delete require.cache[require.resolve('./userModel')];
delete require.cache[require.resolve('./simpleAuth')];

const userModel = require('./userModel');

async function testDirect() {
    console.log('🧪 Direct userModel Test\n');
    
    try {
        console.log('Testing if getLeaderboardWithRank exists...');
        console.log('typeof getLeaderboardWithRank:', typeof userModel.getLeaderboardWithRank);
        console.log('\nAll exported functions from userModel:');
        console.log(Object.keys(userModel));
        
        if (typeof userModel.getLeaderboardWithRank === 'function') {
            console.log('\n✅ Function exists! Testing with user ID "4"...');
            const result = await userModel.getLeaderboardWithRank('4');
            console.log('Result:', JSON.stringify(result, null, 2));
        } else {
            console.log('\n❌ Function NOT found in exports!');
        }
        
    } catch (error) {
        console.error('❌ Error:', error);
    }
    
    process.exit(0);
}

testDirect();
