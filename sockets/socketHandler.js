const socketHandler = (io) => {
  io.on('connection', (socket) => {
    console.log(`✅ New client connected: ${socket.id}`);

    // Join a specific poll room
    socket.on('joinPoll', (pollId) => {
      socket.join(`poll_${pollId}`);
      console.log(`User ${socket.id} joined poll room: ${pollId}`);
    });

    // Leave a poll room
    socket.on('leavePoll', (pollId) => {
      socket.leave(`poll_${pollId}`);
      console.log(`User ${socket.id} left poll room: ${pollId}`);
    });

    // Handle real-time vote updates
    socket.on('vote', (data) => {
      const { pollId, optionIndex } = data;
      // Broadcast to all clients in this poll room
      io.to(`poll_${pollId}`).emit('voteUpdate', data);
    });

    // Handle disconnection
    socket.on('disconnect', () => {
      console.log(`❌ Client disconnected: ${socket.id}`);
    });

    // Handle errors
    socket.on('error', (error) => {
      console.error('Socket error:', error);
    });
  });
};

module.exports = socketHandler;
