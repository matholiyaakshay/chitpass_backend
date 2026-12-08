/**
 * COPY THIS CODE TO YOUR FRONTEND
 * 
 * This fixes the WebSocket connection issues with Render.com
 * Replace your existing Socket.IO initialization with this code
 */

import { io } from "socket.io-client";

// Configuration
const BACKEND_URL = "https://chitpass-backend.onrender.com";

let socket = null;
let connectionStatusCallbacks = [];

/**
 * Initialize Socket.IO connection with Render-compatible settings
 * @param {Function} onStatusChange - Callback for connection status changes
 * @returns {Socket} Socket.IO instance
 */
export const initSocket = (onStatusChange) => {
  if (socket && socket.connected) {
    console.log("✅ Socket already connected:", socket.id);
    return socket;
  }

  if (socket) {
    console.log("♻️ Reconnecting existing socket...");
    socket.connect();
    return socket;
  }

  console.log("🔌 Initializing new Socket.IO connection...");

  // Render.com optimized configuration
  socket = io(BACKEND_URL, {
    // CRITICAL: Start with polling, then upgrade to websocket
    transports: ["polling", "websocket"],
    upgrade: true,
    
    // Reconnection settings for Render's wake-up time
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    reconnectionAttempts: 10,
    
    // Longer timeouts for Render free tier (wakes from sleep)
    timeout: 30000, // 30 seconds for initial connection
    
    // Auto-connect immediately
    autoConnect: true,
    
    // Force new connection (don't reuse)
    forceNew: false,
    
    // Send credentials for CORS
    withCredentials: true,
  });

  // Register status callback
  if (onStatusChange) {
    connectionStatusCallbacks.push(onStatusChange);
  }

  // Connection successful
  socket.on("connect", () => {
    console.log("✅ Socket connected successfully!", socket.id);
    notifyStatusChange("connected", { socketId: socket.id });
  });

  // Connection error (server sleeping, network issue, etc.)
  socket.on("connect_error", (error) => {
    console.error("❌ Socket connection error:", error.message);
    
    // User-friendly error messages
    let userMessage = "Connection failed";
    if (error.message.includes("timeout")) {
      userMessage = "Server is starting up, please wait...";
    } else if (error.message.includes("websocket")) {
      userMessage = "Switching to fallback connection mode...";
    }
    
    notifyStatusChange("error", { error: userMessage, original: error.message });
  });

  // Disconnected
  socket.on("disconnect", (reason) => {
    console.log("🔌 Socket disconnected:", reason);
    
    const userMessage = reason === "io server disconnect"
      ? "Server disconnected. Reconnecting..."
      : reason === "io client disconnect"
      ? "Disconnected manually"
      : "Connection lost. Reconnecting...";
    
    notifyStatusChange("disconnected", { reason: userMessage });
  });

  // Reconnection attempt
  socket.io.on("reconnect_attempt", (attemptNumber) => {
    console.log(`🔄 Reconnection attempt ${attemptNumber}...`);
    notifyStatusChange("reconnecting", { attempt: attemptNumber });
  });

  // Reconnection successful
  socket.io.on("reconnect", (attemptNumber) => {
    console.log(`✅ Reconnected after ${attemptNumber} attempts`);
    notifyStatusChange("reconnected", { attempts: attemptNumber });
  });

  // Reconnection failed
  socket.io.on("reconnect_failed", () => {
    console.error("❌ Reconnection failed after all attempts");
    notifyStatusChange("failed", { message: "Could not connect to server" });
  });

  return socket;
};

/**
 * Notify all registered callbacks of status changes
 */
function notifyStatusChange(status, data) {
  connectionStatusCallbacks.forEach(callback => {
    try {
      callback(status, data);
    } catch (e) {
      console.error("Status callback error:", e);
    }
  });
}

/**
 * Get the current Socket.IO instance
 * @returns {Socket|null} Socket.IO instance or null
 */
export const getSocket = () => {
  return socket;
};

/**
 * Check if socket is connected
 * @returns {boolean} True if connected
 */
export const isSocketConnected = () => {
  return socket && socket.connected;
};

/**
 * Wait for socket to connect (useful before emitting events)
 * @param {number} timeout - Max wait time in milliseconds
 * @returns {Promise<Socket>} Resolves when connected
 */
export const waitForConnection = (timeout = 30000) => {
  return new Promise((resolve, reject) => {
    if (isSocketConnected()) {
      resolve(socket);
      return;
    }

    if (!socket) {
      reject(new Error("Socket not initialized. Call initSocket() first."));
      return;
    }

    const timeoutId = setTimeout(() => {
      reject(new Error("Connection timeout. Server may be sleeping."));
    }, timeout);

    const onConnect = () => {
      clearTimeout(timeoutId);
      cleanup();
      resolve(socket);
    };

    const onError = (error) => {
      clearTimeout(timeoutId);
      cleanup();
      reject(error);
    };

    const cleanup = () => {
      socket.off("connect", onConnect);
      socket.off("connect_error", onError);
    };

    socket.once("connect", onConnect);
    socket.once("connect_error", onError);
  });
};

/**
 * Manually disconnect socket
 */
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    console.log("🔌 Socket manually disconnected");
  }
};

/**
 * Emit an event and wait for response (with auto-connect)
 * @param {string} event - Event name
 * @param {object} data - Event data
 * @param {number} timeout - Response timeout
 * @returns {Promise<any>} Server response
 */
export const emitWithResponse = async (event, data, timeout = 10000) => {
  // Ensure connected first
  if (!isSocketConnected()) {
    console.log("⏳ Not connected, waiting for connection...");
    await waitForConnection();
  }

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`Event '${event}' timed out after ${timeout}ms`));
    }, timeout);

    socket.emit(event, data, (response) => {
      clearTimeout(timeoutId);
      resolve(response);
    });
  });
};

/**
 * Health check the backend server
 * @returns {Promise<boolean>} True if server is healthy
 */
export const healthCheck = async () => {
  try {
    const response = await fetch(`${BACKEND_URL}/health`);
    const data = await response.json();
    return data.status === "ok";
  } catch (error) {
    console.error("Health check failed:", error);
    return false;
  }
};

/**
 * Wake up server if sleeping (Render free tier)
 * Call this before connecting Socket.IO
 * @returns {Promise<boolean>} True if server responded
 */
export const wakeUpServer = async () => {
  console.log("⏰ Waking up server...");
  const start = Date.now();
  const healthy = await healthCheck();
  const duration = Date.now() - start;
  
  if (healthy) {
    console.log(`✅ Server is awake (${duration}ms)`);
    return true;
  } else {
    console.log("❌ Server health check failed");
    return false;
  }
};

// Optional: Keep server awake (ping every 10 minutes)
let keepAliveInterval = null;

export const startKeepAlive = () => {
  if (keepAliveInterval) return;
  
  console.log("💓 Starting keep-alive pings...");
  keepAliveInterval = setInterval(async () => {
    await healthCheck();
  }, 10 * 60 * 1000); // 10 minutes
};

export const stopKeepAlive = () => {
  if (keepAliveInterval) {
    clearInterval(keepAliveInterval);
    keepAliveInterval = null;
    console.log("💔 Stopped keep-alive pings");
  }
};

/**
 * EXAMPLE USAGE IN YOUR COMPONENT
 */
/*

import React, { useEffect, useState } from 'react';
import { initSocket, waitForConnection, emitWithResponse, wakeUpServer, isSocketConnected } from './socket';

function GameRoom() {
  const [status, setStatus] = useState("disconnected");
  const [roomCode, setRoomCode] = useState("");
  const [players, setPlayers] = useState([]);

  useEffect(() => {
    // Initialize socket on component mount
    const handleStatus = (newStatus, data) => {
      setStatus(newStatus);
      console.log("Connection status:", newStatus, data);
    };

    // Wake up server first (important for Render free tier!)
    wakeUpServer().then(() => {
      // Then connect socket
      initSocket(handleStatus);
    });

    return () => {
      // Optional: disconnect on unmount
      // disconnectSocket();
    };
  }, []);

  const createRoom = async () => {
    try {
      // Show loading
      setStatus("Connecting...");
      
      // Ensure connected
      if (!isSocketConnected()) {
        await waitForConnection(30000);
      }

      // Create room
      const response = await emitWithResponse("create_room", {
        name: "Player1",
        totalSeats: 4,
        userId: null,
        avatar: "🎮"
      });

      if (response.ok) {
        setRoomCode(response.code);
        setPlayers(response.players);
        console.log("Room created:", response.code);
      } else {
        alert("Failed: " + response.error);
      }
    } catch (error) {
      console.error("Create room error:", error);
      alert("Connection error: " + error.message);
    }
  };

  return (
    <div>
      <h1>Game Room</h1>
      <p>Status: {status}</p>
      {status === "connected" ? (
        <button onClick={createRoom}>Create Room</button>
      ) : (
        <p>Connecting to server...</p>
      )}
      {roomCode && <p>Room Code: {roomCode}</p>}
    </div>
  );
}

*/
