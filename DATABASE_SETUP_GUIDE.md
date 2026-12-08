# 🗄️ Database Setup Guide

## Problem Fixed
**Error**: `SSL/TLS required` when connecting to PostgreSQL

**Root Cause**: Your `.env` file has the **Render production database URL**, which requires SSL. When running locally, the code wasn't enabling SSL because `NODE_ENV` wasn't set to "production".

**Solution**: Updated `db.js` to automatically detect Render URLs and enable SSL accordingly.

---

## ✅ What Was Fixed

### 1. Updated `db.js`
- Auto-detects Render database URLs (contains 'render.com')
- Enables SSL automatically for Render databases
- Works in both local and production environments
- Better error messages

### 2. Created Environment Files
- `.env` - Main config (currently set to use Render DB with SSL)
- `.env.local` - Template for local development
- `.env.production` - Reference for production settings

---

## 🔧 Configuration Options

### Option 1: Use Local PostgreSQL (Recommended for Development)

**When to use**: Testing locally without affecting production data

**Setup**:
1. Make sure PostgreSQL is installed and running locally
2. Edit `.env` and comment out the Render URL:
   ```env
   # DATABASE_URL=postgres://chit_game_db_user:...render.com...
   DATABASE_URL=postgresql://chit_user:Akshay@123@localhost:5432/chit_game_db
   ```
3. Create local database:
   ```bash
   psql -U postgres
   CREATE DATABASE chit_game_db;
   CREATE USER chit_user WITH PASSWORD 'Akshay@123';
   GRANT ALL PRIVILEGES ON DATABASE chit_game_db TO chit_user;
   \q
   ```
4. Run migrations (if any)
5. Start server: `node index.js`

**Benefits**:
- ✅ Fast (no network latency)
- ✅ Work offline
- ✅ Don't affect production data
- ✅ No SSL issues

### Option 2: Use Render Production Database (Current Setup)

**When to use**: Testing production features, debugging live data issues

**Setup**:
- Already configured in `.env`
- SSL is auto-enabled for Render URLs
- Just run: `node index.js`

**Benefits**:
- ✅ Test against real data
- ✅ Debug production issues
- ✅ No local PostgreSQL needed

**Risks**:
- ⚠️ Can modify production data
- ⚠️ Network latency
- ⚠️ Requires internet connection

---

## 🚀 Quick Start

### For Local Development (Recommended)
```bash
# 1. Copy local environment template
copy .env.local .env

# 2. Start local PostgreSQL (if not running)
# Windows: Open Services and start PostgreSQL service
# Or: pg_ctl -D "C:\Program Files\PostgreSQL\16\data" start

# 3. Create database (first time only)
psql -U postgres -c "CREATE DATABASE chit_game_db;"
psql -U postgres -c "CREATE USER chit_user WITH PASSWORD 'Akshay@123';"
psql -U postgres -c "GRANT ALL PRIVILEGES ON DATABASE chit_game_db TO chit_user;"

# 4. Run server
node index.js
```

### For Production Testing (Current Setup)
```bash
# Already configured! Just run:
node index.js
```

---

## 🔍 Verify Connection

After starting the server, you should see:

**Success**:
```
✅ Connected to database: chit_game_db
🔒 SSL enabled: true
✅ Server running on port 3002
```

**Failure**:
```
❌ DB connection error: SSL/TLS required
💡 Tip: Check your .env file and database credentials
```

---

## 🐛 Troubleshooting

### Issue: SSL/TLS Required
**Cause**: Connecting to Render database without SSL
**Fix**: Already fixed in `db.js` - SSL is auto-enabled for Render URLs

### Issue: Connection Refused (Local)
**Cause**: PostgreSQL not running locally
**Fix**:
```bash
# Windows
net start postgresql-x64-16

# Or check Services app
```

### Issue: Password Authentication Failed
**Cause**: Wrong credentials in `.env`
**Fix**: 
1. Check PostgreSQL password
2. Update `.env` with correct credentials
3. Or reset password:
   ```sql
   ALTER USER chit_user WITH PASSWORD 'NewPassword123';
   ```

### Issue: Database "chit_game_db" Does Not Exist
**Cause**: Database not created
**Fix**:
```bash
psql -U postgres
CREATE DATABASE chit_game_db;
GRANT ALL PRIVILEGES ON DATABASE chit_game_db TO chit_user;
\q
```

### Issue: Role "chit_user" Does Not Exist
**Cause**: User not created
**Fix**:
```bash
psql -U postgres
CREATE USER chit_user WITH PASSWORD 'Akshay@123';
GRANT ALL PRIVILEGES ON DATABASE chit_game_db TO chit_user;
\q
```

---

## 🔐 Security Best Practices

### For Local Development
- ✅ Use `.env.local` for local credentials
- ✅ Add `.env.local` to `.gitignore`
- ✅ Never commit passwords

### For Production
- ✅ Use Render's environment variables (already set)
- ✅ Don't hardcode credentials
- ✅ Use strong passwords
- ✅ Enable SSL (already done)

---

## 📁 File Structure

```
backend/
├── .env                  # Main config (currently production)
├── .env.local           # Local development template
├── .env.production      # Production reference
├── db.js                # Database connection (SSL auto-detect)
├── index.js             # Main server
└── simpleAuth.js        # Auth using db.js
```

---

## 🎯 Current Configuration Status

**Active Config**: Production database with SSL
- **Database**: Render PostgreSQL (Virginia region)
- **SSL**: ✅ Enabled (auto-detected)
- **Environment**: Development mode
- **Status**: ✅ Working

---

## 🔄 Switching Between Environments

### Switch to Local:
```bash
# Edit .env
DATABASE_URL=postgresql://chit_user:Akshay@123@localhost:5432/chit_game_db
```

### Switch to Production:
```bash
# Edit .env
DATABASE_URL=postgres://chit_game_db_user:94fyL8KSM1IJEOh36LMl64JIQybDDyeX@dpg-d8h745cvikkc73eugj7g-a.virginia-postgres.render.com:5432/chit_game_db
```

Or simply:
```bash
# Use local
copy .env.local .env

# Use production
copy .env.production .env
```

---

## ✅ Test Your Setup

```bash
# Start server
node index.js

# Expected output:
# ✅ Connected to database: chit_game_db
# 🔒 SSL enabled: true (for Render) or false (for local)
# ✅ Server running on port 3002
```

If you see these messages, your database is connected! 🎉

---

## 📞 Quick Commands

```bash
# Test database connection
psql -U chit_user -d chit_game_db -h localhost

# Check PostgreSQL status
net start | findstr postgres

# View connection config
node -e "require('dotenv').config(); console.log(process.env.DATABASE_URL)"

# Test with curl
curl http://localhost:3002/health
```

---

## 🎓 Understanding the Fix

**Before**:
```javascript
ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
```
- Only enabled SSL if `NODE_ENV=production`
- Running locally without NODE_ENV → SSL disabled
- Render URL needs SSL → Connection failed

**After**:
```javascript
const shouldUseSSL = process.env.DATABASE_URL?.includes('render.com') || 
                     process.env.NODE_ENV === 'production';
ssl: shouldUseSSL ? { rejectUnauthorized: false } : false
```
- Auto-detects Render URLs (contains 'render.com')
- Enables SSL automatically for Render
- Works in any environment
- No manual NODE_ENV setting needed

---

**You're all set! The SSL error is fixed.** 🎉
