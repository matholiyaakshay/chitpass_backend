// Test script to verify leaderboard functionality
const auth = require('./simpleAuth');
const userModel = require('./userModel');

async function testLeaderboard() {
    console.log('🧪 Testing Leaderboard Functionality\n');
    
    try {
        // Test 1: Get all users
        console.log('📊 Test 1: Getting all users...');
        const allUsers = await userModel.getAllUsers();
        console.log(`Found ${allUsers.length} users in database`);
        if (allUsers.length > 0) {
            console.log('Sample users:', allUsers.slice(0, 3).map(u => ({
                id: u.id,
                username: u.username,
                points: u.points
            })));
        }
        console.log('');
        
        // Test 2: Get top players (old method)
        console.log('📊 Test 2: Getting top 50 players (old method)...');
        const topPlayers = await auth.getLeaderboard();
        console.log(`Returned ${topPlayers.length} players`);
        if (topPlayers.length > 0) {
            console.log('Top 3:', topPlayers.slice(0, 3).map(u => ({
                username: u.username,
                points: u.points
            })));
        }
        console.log('');
        
        // Test 3: Get leaderboard with rank (new method)
        if (allUsers.length > 0) {
            const testUserId = allUsers[0].id;
            console.log(`📊 Test 3: Getting leaderboard with rank for user ${testUserId}...`);
            const leaderboardData = await auth.getLeaderboardWithUserRank(testUserId);
            console.log('Response structure:', {
                topPlayers: leaderboardData.topPlayers?.length || 0,
                currentUser: leaderboardData.currentUser ? {
                    username: leaderboardData.currentUser.username,
                    rank: leaderboardData.currentUser.rank,
                    points: leaderboardData.currentUser.points
                } : null
            });
            console.log('');
            
            // Test with a middle-ranked user if available
            if (allUsers.length > 10) {
                const midUserId = allUsers[10].id;
                console.log(`📊 Test 4: Testing with middle-ranked user ${midUserId}...`);
                const midData = await auth.getLeaderboardWithUserRank(midUserId);
                console.log('Middle user data:', {
                    username: midData.currentUser?.username,
                    rank: midData.currentUser?.rank,
                    points: midData.currentUser?.points
                });
            }
        } else {
            console.log('⚠️  No users in database to test with');
        }
        
        console.log('\n✅ All tests completed!');
        
    } catch (error) {
        console.error('❌ Test failed:', error);
    }
    
    process.exit(0);
}

testLeaderboard();
