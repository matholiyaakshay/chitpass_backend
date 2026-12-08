// Test the actual API endpoint
const fetch = require('node-fetch');

async function testAPI() {
    console.log('🧪 Testing /api/leaderboard endpoint\n');
    
    try {
        // Test without token
        console.log('Test 1: Without token');
        const response1 = await fetch('http://localhost:3002/api/leaderboard');
        const data1 = await response1.json();
        console.log('Response:', JSON.stringify(data1, null, 2));
        console.log('');
        
        // Note: To test with token, you'd need a valid JWT token
        // For now, this will show if the endpoint is working
        
    } catch (error) {
        console.error('❌ Error:', error.message);
        console.log('\n⚠️  Make sure the backend server is running on port 3002');
    }
    
    process.exit(0);
}

testAPI();
