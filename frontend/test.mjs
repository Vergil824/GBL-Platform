import { io } from 'socket.io-client';

const s = io('http://localhost:45231', { transports: ['websocket'] });
s.on('message', (m) => console.log('recv:', m));
s.on('connect', () => {
  const PIN = '86E0B3'; // replace
  s.send(JSON.stringify({
    type: 'HANDSHAKE',
    body: JSON.stringify({ pin: PIN, name: 'Charlie' })
  }));
});