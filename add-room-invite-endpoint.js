// ADD THIS CODE TO backend/index.js
// Place it AFTER the app.delete('/api/friends/:friendId') endpoint (around line 860)
// and BEFORE the "// rooms: { [code]: { players, host, started, game } }" comment

// ── Room Invitation Endpoint ────────────────────────────────────────────────────

app.post('/api/rooms/invite', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.json({ success: false, error: 'No token' });
  
  const decoded = auth.verifyToken(token);
  if (!decoded) return res.json({ success: false, error: 'Invalid token' });
  
  const { roomCode, friendId, friendUsername } = req.body;
  
  if (!roomCode || !friendId) {
    return res.json({ success: false, error: 'Room code and friend ID required' });
  }
  
  try {
    // Check if room exists
    const room = rooms[roomCode];
    if (!room) {
      return res.json({ success: false, error: 'Room not found' });
    }
    
    // Check if room is full
    if (room.players.length >= room.totalSeats) {
      return res.json({ success: false, error: 'Room is full' });
    }
    
    // Check if game already started
    if (room.started) {
      return res.json({ success: false, error: 'Game already started' });
    }
    
    // Send notification to friend (create notification in database)
    const inviterUser = await auth.getUserById(decoded.id);
    await auth.createNotification(
      friendId,
      '🎮 Room Invitation',
      `${inviterUser.username} invited you to join room ${roomCode}`,
      'room_invite',
      '🎮'
    );
    
    // Emit socket event to friend if they're online
    const friendSockets = Object.values(io.sockets.sockets).filter(
      s => s.data.userId === friendId
    );
    
    friendSockets.forEach(socket => {
      socket.emit('room_invitation', {
        roomCode,
        inviterName: inviterUser.username,
        inviterId: decoded.id,
        totalSeats: room.totalSeats,
        currentPlayers: room.players.length
      });
    });
    
    res.json({ 
      success: true, 
      message: `Invitation sent to ${friendUsername}`,
      notified: friendSockets.length > 0
    });
  } catch (error) {
    console.error('Room invite error:', error);
    res.json({ success: false, error: 'Failed to send invitation' });
  }
});
