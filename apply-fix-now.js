// This script will fix userModel.js by replacing the broken functions
const fs = require('fs');
const path = require('path');

// Read the correct functions
const correctFunctions = fs.readFileSync('COPY_THESE_FUNCTIONS.js', 'utf8');

// Extract just the function bodies
const getDailyRewardMatch = correctFunctions.match(/async function getDailyRewardStatus\(userId\)[\s\S]*?^}/m);
const claimDailyRewardMatch = correctFunctions.match(/async function claimDailyReward\(userId\)[\s\S]*?^}/m);

if (!getDailyRewardMatch || !claimDailyRewardMatch) {
    console.error('❌ Could not extract functions from COPY_THESE_FUNCTIONS.js');
    process.exit(1);
}

const correctGetStatus = getDailyRewardMatch[0];
const correctClaim = claimDailyRewardMatch[0];

// Read current userModel.js
let content = fs.readFileSync('userModel.js', 'utf8');

// Replace getDailyRewardStatus (all instances)
// Match from function start to its closing brace
const getStatusRegex = /async function getDailyRewardStatus\(userId\)[\s\S]*?^}\s*$/gm;
const getStatusMatches = content.match(getStatusRegex);
console.log(`Found ${getStatusMatches ? getStatusMatches.length : 0} getDailyRewardStatus functions`);

content = content.replace(getStatusRegex, correctGetStatus);

// Replace claimDailyReward (all instances)
const claimRegex = /async function claimDailyReward\(userId\)[\s\S]*?^}\s*$/gm;
const claimMatches = content.match(claimRegex);
console.log(`Found ${claimMatches ? claimMatches.length : 0} claimDailyReward functions`);

content = content.replace(claimRegex, correctClaim);

// Write back
fs.writeFileSync('userModel.js', content);

console.log('✅ Fixed userModel.js successfully!');
console.log('✅ Replaced all getDailyRewardStatus functions');
console.log('✅ Replaced all claimDailyReward functions');
console.log('\n🎯 Now run: node test-daily-reward-debug.js 2');
