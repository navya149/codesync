const usernameInput = document.getElementById('username');
const roomIdInput = document.getElementById('roomId');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const errorMsg = document.getElementById('error-msg');

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

function setError(msg) {
  errorMsg.textContent = msg;
  setTimeout(() => { errorMsg.textContent = ''; }, 3000);
}

function updateButtons() {
  const hasName = usernameInput.value.trim().length > 0;
  createBtn.disabled = !hasName;

  const hasRoom = roomIdInput.value.trim().length === 6;
  joinBtn.disabled = !(hasName && hasRoom);
}

usernameInput.addEventListener('input', updateButtons);
roomIdInput.addEventListener('input', () => {
  roomIdInput.value = roomIdInput.value.toUpperCase();
  updateButtons();
});

// Enter key support
usernameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') roomIdInput.focus();
});

roomIdInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !joinBtn.disabled) joinBtn.click();
});

createBtn.addEventListener('click', () => {
  const name = usernameInput.value.trim();
  if (!name) return setError('Please enter your name first.');

  const roomId = generateRoomId();
  sessionStorage.setItem('cs_name', name);
  sessionStorage.setItem('cs_room', roomId);
  window.location.href = `/editor.html`;
});

joinBtn.addEventListener('click', () => {
  const name = usernameInput.value.trim();
  const room = roomIdInput.value.trim().toUpperCase();

  if (!name) return setError('Please enter your name.');
  if (room.length !== 6) return setError('Room ID must be 6 characters.');

  sessionStorage.setItem('cs_name', name);
  sessionStorage.setItem('cs_room', room);
  window.location.href = `/editor.html`;
});
