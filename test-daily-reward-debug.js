// TEST SCRIPT - Run this to debug daily reward issue
// Usage: node test-daily-reward-debug.js YOUR_USER_ID

const auth = require('./simpleAuth');

const userId = process.argv[2];

if (!userId) {
    console.log('❌ Please provide user ID');
    console.log('Usage: node test-daily-reward-debug.js YOUR_USER_ID');
    process.exit(1);
}

async function testDailyReward() {
    console.log('\n================================');
    console.log('🔍 DAILY REWARD DEBUG TEST');
    console.log('================================\n');
    
    console.log(`Testing for User ID: ${userId}\n`);
    
    // Test 1: Get status BEFORE claiming
    console.log('📊 TEST 1: Getting reward status...');
    const status1 = await auth.getDailyRewardStatus(userId);
    console.log('Status:', JSON.stringify(status1, null, 2));
    
    if (!status1.success) {
        console.log('❌ Failed to get status:', status1.error);
        process.exit(1);
    }
    
    console.log(`\n✅ Current Status:`);
    console.log(`   Can Claim: ${status1.canClaim ? '✅ YES' : '❌ NO'}`);
    console.log(`   Current Streak: ${status1.currentStreak}`);
    console.log(`   Next Streak: ${status1.nextStreak}`);
    console.log(`   Reward Amount: ${status1.rewardAmount} points`);
    console.log(`   Last Claim Date: ${status1.lastClaimDate || 'Never'}`);
    
    if (!status1.canClaim) {
        console.log('\n⚠️  You already claimed today!');
        console.log('   The system is working correctly.');
        console.log('   Wait until midnight to claim again.');
        process.exit(0);
    }
    
    // Test 2: Try to claim
    console.log('\n💰 TEST 2: Attempting to claim reward...');
    const claim1 = await auth.claimDailyReward(userId);
    console.log('Claim Result:', JSON.stringify(claim1, null, 2));
    
    if (!claim1.success) {
        console.log('❌ Failed to claim:', claim1.error);
        process.exit(1);
    }
    
    console.log(`\n✅ Claim Successful!`);
    console.log(`   Points Earned: +${claim1.pointsEarned}`);
    console.log(`   New Streak: ${claim1.newStreak}`);
    console.log(`   Total Points: ${claim1.totalPoints}`);
    
    // Test 3: Try to claim AGAIN (should fail)
    console.log('\n🔄 TEST 3: Attempting to claim again (should fail)...');
    const claim2 = await auth.claimDailyReward(userId);
    console.log('Second Claim Result:', JSON.stringify(claim2, null, 2));
    
    if (claim2.success) {
        console.log('❌ BUG FOUND: Was able to claim twice!');
        console.log('   This should not happen!');
        process.exit(1);
    }
    
    console.log(`\n✅ Correctly Rejected!`);
    console.log(`   Error: ${claim2.error}`);
    
    // Test 4: Check status AFTER claiming
    console.log('\n📊 TEST 4: Getting status after claim...');
    const status2 = await auth.getDailyRewardStatus(userId);
    console.log('Status After Claim:', JSON.stringify(status2, null, 2));
    
    console.log(`\n📈 Final Status:`);
    console.log(`   Can Claim: ${status2.canClaim ? '❌ BUG!' : '✅ Correctly NO'}`);
    console.log(`   Current Streak: ${status2.currentStreak}`);
    console.log(`   Next Streak: ${status2.nextStreak}`);
    console.log(`   Last Claim Date: ${status2.lastClaimDate}`);
    
    if (status2.canClaim) {
        console.log('\n❌ BUG CONFIRMED: System says can claim after just claiming!');
        console.log('   Issue: Date comparison is not working correctly');
    } else {
        console.log('\n✅ ALL TESTS PASSED!');
        console.log('   The daily reward system is working correctly.');
    }
    
    console.log('\n================================\n');
    process.exit(0);
}

testDailyReward().catch(error => {
    console.error('❌ Test failed with error:', error);
    process.exit(1);
});
