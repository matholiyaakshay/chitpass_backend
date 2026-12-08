# WebSocket Connection Debugging Guide

## Problem
WebSocket connection to `wss://chitpass-backend.onrender.com/socket.io/?EIO=4&transport=websocket` is failing, causing:
- Room not found errors
- AI bots not joining
- Game not starting

## Root Causes

### 1. **Render.com Free Tier Sleeps After Inactivity**
   - Free Render services sleep after 15 minutes of inactivity
   - Takes 30-60 seconds to wake up on first request
   - WebSocket connections time out during wake-up

### 2. **WebSocket Transport Issues**
   - Render may block pure WebSocket connections
   - Need to fallback to polling first, then upgrade
   - Missing transport configuration

### 3. **CORS Configuration**
   - WebSocket handshake needs proper CORS headers
   - Origin mismatch between frontend and backend

## Solutions Applied

### Backend Changes (Already Applied ✅)

1. **Socket.IO Configuration Enhanced**
   ```javascript
   const io = new Server(server, {
     cors: {
       origin: ["https://chitpass-frontend.vercel.app", "http://localhost:5173"],
       methods: ["GET", "POST"],
       credentials: true,
     },
     transports: ["websocket", "polling"], // Allow fallback
     allowEIO3: true, // Backwards compatibility
     pingTimeout: 60000, // 60 seconds
     pingInterval: 25000, // 25 seconds
     upgradeTimeout: 30000, // 30 seconds
     connectTimeout: 45000, // 45 seconds
   });
   ```

2. **Error Handling & Logging Added**
   - Connection error logging
   - Health check endpoint: `/health`
   - Test page: `/test-socket`

### Frontend Changes Needed ⚠️

Your frontend Socket.IO client needs these settings:

```javascript
import { io } from "socket.io-client";

const socket = io("https://chitpass-backend.onrender.com", {
  transports: ["polling", "websocket"], // Start with polling, then upgrade
  upgrade: true,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 10, // More attempts for Render wake-up
  timeout: 30000, // 30 seconds for initial connection
  autoConnect: true,
  forceNew: false,
  withCredentials: true,
});

// Add connection handlers
socket.on("connect", () => {
  console.log("✅ Connected to server:", socket.id);
});

socket.on("connect_error", (error) => {
  console.error("❌ Connection error:", error.message);
  // Show user-friendly message: "Server is starting up, please wait..."
});

socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
});
```

## Testing Steps

### Step 1: Test Backend Health
```bash
curl https://chitpass-backend.onrender.com/health
```
Should return: `{"status":"ok","timestamp":"..."}`

If this fails or takes >30 seconds, your backend is sleeping or down.

### Step 2: Use Test Page
1. Deploy the backend
2. Visit: `https://chitpass-backend.onrender.com/test-socket`
3. Click "Connect" button
4. Check the logs for connection status
5. Try "Test Room Creation"

### Step 3: Check Render Logs
1. Go to Render dashboard
2. Select your service
3. View "Logs" tab
4. Look for:
   - ✅ Server startup messages
   - ✅ Socket.IO connection logs
   - ❌ Any errors or crashes

### Step 4: Frontend Connection Order
The connection must happen in this order:
1. Frontend loads
2. Makes HTTP request to wake up Render (if sleeping)
3. Waits for `/health` endpoint to respond
4. THEN connects Socket.IO
5. Socket.IO starts with "polling" transport
6. After successful handshake, upgrades to "websocket"

## Common Issues & Fixes

### Issue: "Room not found"
**Cause**: Socket.IO never connected, so room creation event wasn't received by server.
**Fix**: Ensure Socket.IO connects BEFORE trying to create/join rooms.

### Issue: Bots don't join
**Cause**: Room doesn't exist on server because WebSocket is disconnected.
**Fix**: Check connection status before showing "Start Game" button.

### Issue: Connection fails immediately
**Cause**: Render service is sleeping (free tier).
**Fix**: 
1. Add loading state: "Waking up server..."
2. Increase `timeout` to 30000ms
3. Increase `reconnectionAttempts` to 10
4. Start with "polling" transport

### Issue: Works locally but not on production
**Cause**: CORS or transport mismatch.
**Fix**: 
1. Verify frontend URL is in backend CORS list
2. Use exact URLs (no trailing slashes)
3. Check browser console for specific error messages

## Frontend Implementation Example

```javascript
// socket.js
import { io } from "socket.io-client";

let socket = null;
let isConnecting = false;
let connectionStatus = "disconnected";

export const initSocket = (onStatusChange) => {
  if (socket) return socket;
  
  isConnecting = true;
  connectionStatus = "connecting";
  onStatusChange?.("connecting");
  
  socket = io("https://chitpass-backend.onrender.com", {
    transports: ["polling", "websocket"],
    upgrade: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    reconnectionAttempts: 10,
    timeout: 30000,
    autoConnect: true,
  });
  
  socket.on("connect", () => {
    console.log("✅ Socket connected:", socket.id);
    isConnecting = false;
    connectionStatus = "connected";
    onStatusChange?.("connected");
  });
  
  socket.on("connect_error", (error) => {
    console.error("❌ Connection error:", error.message);
    connectionStatus = "error";
    onStatusChange?.("error", error.message);
  });
  
  socket.on("disconnect", (reason) => {
    console.log("Disconnected:", reason);
    connectionStatus = "disconnected";
    onStatusChange?.("disconnected");
    
    // Auto-reconnect for most reasons except manual disconnect
    if (reason !== "io client disconnect") {
      socket.connect();
    }
  });
  
  return socket;
};

export const getSocket = () => socket;

export const isSocketConnected = () => {
  return socket && socket.connected;
};

export const waitForConnection = (timeout = 30000) => {
  return new Promise((resolve, reject) => {
    if (isSocketConnected()) {
      resolve(socket);
      return;
    }
    
    const timeoutId = setTimeout(() => {
      reject(new Error("Connection timeout"));
    }, timeout);
    
    socket.once("connect", () => {
      clearTimeout(timeoutId);
      resolve(socket);
    });
    
    socket.once("connect_error", (error) => {
      clearTimeout(timeoutId);
      reject(error);
    });
  });
};
```

```javascript
// In your room/game component
import { initSocket, waitForConnection, isSocketConnected } from './socket';

const createRoom = async () => {
  if (!isSocketConnected()) {
    setStatus("Connecting to server...");
    try {
      await waitForConnection();
    } catch (error) {
      setError("Failed to connect to server. Please try again.");
      return;
    }
  }
  
  const socket = getSocket();
  socket.emit("create_room", {
    name: playerName,
    totalSeats: 4,
    userId: user?.id,
    avatar: user?.avatar
  }, (response) => {
    if (response.ok) {
      setRoomCode(response.code);
      setPlayers(response.players);
    } else {
      setError(response.error);
    }
  });
};
```

## Render-Specific Configuration

### Keep Service Awake (Paid Plan Only)
If using a paid plan, enable "Always On" in Render dashboard.

### Free Tier Workaround
1. Add health check ping from frontend every 10 minutes
2. Show "Server is waking up..." message on first connection
3. Add retry logic with exponential backoff

```javascript
// Ping health endpoint every 10 minutes to keep service awake
setInterval(async () => {
  try {
    await fetch("https://chitpass-backend.onrender.com/health");
  } catch (e) {
    console.log("Health ping failed");
  }
}, 10 * 60 * 1000); // 10 minutes
```

## Deployment Checklist

- [x] Backend: Socket.IO transports configured
- [x] Backend: CORS origins include frontend URL
- [x] Backend: Health check endpoint added
- [x] Backend: Error logging enabled
- [ ] Frontend: Socket.IO client updated with new settings
- [ ] Frontend: Connection status UI added
- [ ] Frontend: Wait for connection before room operations
- [ ] Frontend: Health ping implemented (optional)
- [ ] Test: Visit `/test-socket` page after deployment
- [ ] Test: Check Render logs for errors
- [ ] Test: Try creating room from actual frontend

## Need More Help?

1. **Check Render Logs**: Most issues show up here
2. **Use Test Page**: `/test-socket` isolates frontend vs backend issues
3. **Browser Console**: Check for specific error messages
4. **Network Tab**: See exact WebSocket handshake failures
