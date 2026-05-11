const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

function genCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c = '';
  for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)];
  return c;
}

io.on('connection', (socket) => {

  socket.on('create-room', ({ name }) => {
    let code;
    do { code = genCode(); } while (rooms[code]);
    rooms[code] = {
      code,
      host: socket.id,
      hostName: name,
      phase: 'lobby',
      players: [{ id: socket.id, name, score: 0 }],
      currentQ: 0,
      votes: {},
      totalDrinks: 0,
    };
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = name;
    socket.emit('room-created', { code });
    io.to(code).emit('room-update', rooms[code]);
  });

  socket.on('join-room', ({ name, code }) => {
    code = code.toUpperCase();
    const room = rooms[code];
    if (!room) { socket.emit('join-error', 'Sala no encontrada.'); return; }
    if (room.phase !== 'lobby') { socket.emit('join-error', 'El juego ya comenzó.'); return; }
    if (room.players.length >= 8) { socket.emit('join-error', 'Sala llena (máx. 8).'); return; }
    if (room.players.find(p => p.name === name)) { socket.emit('join-error', 'Ese nombre ya está en uso.'); return; }
    room.players.push({ id: socket.id, name, score: 0 });
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = name;
    socket.emit('join-ok', { code });
    io.to(code).emit('room-update', room);
  });

  socket.on('start-game', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;
    room.phase = 'question';
    room.votes = {};
    io.to(code).emit('room-update', room);
  });

  socket.on('cast-vote', ({ voted }) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.phase !== 'question') return;
    if (room.votes[socket.playerName] !== undefined) return;
    room.votes[socket.playerName] = voted;
    if (voted) {
      const p = room.players.find(x => x.name === socket.playerName);
      if (p) p.score++;
      room.totalDrinks++;
    }
    io.to(code).emit('room-update', room);
    const allVoted = room.players.every(p => room.votes[p.name] !== undefined);
    if (allVoted) {
      room.phase = 'results';
      io.to(code).emit('room-update', room);
    }
  });

  socket.on('next-question', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;
    room.currentQ++;
    room.votes = {};
    room.phase = room.currentQ >= 20 ? 'end' : 'question';
    io.to(code).emit('room-update', room);
  });

  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    const room = rooms[code];
    room.players = room.players.filter(p => p.id !== socket.id);
    if (room.players.length === 0) { delete rooms[code]; return; }
    if (room.host === socket.id) {
      room.host = room.players[0].id;
      room.hostName = room.players[0].name;
    }
    io.to(code).emit('room-update', room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Servidor corriendo en puerto ' + PORT));
