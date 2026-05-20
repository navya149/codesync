// ── Session Check ──
const userName = sessionStorage.getItem('cs_name');
const roomId   = sessionStorage.getItem('cs_room');

if (!userName || !roomId) {
  window.location.href = '/';
}

// ── DOM References ──
const roomIdDisplay  = document.getElementById('roomIdDisplay');
const copyBtn        = document.getElementById('copyBtn');
const copyIcon       = document.getElementById('copyIcon');
const checkIcon      = document.getElementById('checkIcon');
const statusDot      = document.getElementById('statusDot');
const statusText     = document.getElementById('statusText');
const langSelect     = document.getElementById('langSelect');
const leaveBtn       = document.getElementById('leaveBtn');
const userList       = document.getElementById('userList');
const userCount      = document.getElementById('userCount');
const codeEditor     = document.getElementById('codeEditor');
const lineNumbers    = document.getElementById('lineNumbers');
const charCount      = document.getElementById('charCount');
const lineCount      = document.getElementById('lineCount');
const activeTab      = document.getElementById('activeTab');
const toast          = document.getElementById('toast');
const sessionTimer   = document.getElementById('sessionTimer');
const runBtn         = document.getElementById('runBtn');
const runIcon        = document.getElementById('runIcon');
const runSpinner     = document.getElementById('runSpinner');
const runLabel       = document.getElementById('runLabel');
const outputPanel    = document.getElementById('outputPanel');
const outputContent  = document.getElementById('outputContent');
const outputBadge    = document.getElementById('outputBadge');
const clearOutputBtn = document.getElementById('clearOutputBtn');
const closeOutputBtn = document.getElementById('closeOutputBtn');
const stdinInput     = document.getElementById('stdinInput');

// Languages that can't be "run" (markup/config)
const NON_EXECUTABLE = new Set(['html', 'css', 'json', 'markdown', 'sql']);

// ── Run Code (calls our own server's /run endpoint — no API key needed!) ──
runBtn.addEventListener('click', runCode);

async function runCode() {
  const code  = codeEditor.value.trim();
  const lang  = langSelect.value;
  const stdin = stdinInput.value;

  if (!code) {
    showToast('Nothing to run — editor is empty', 'info');
    return;
  }

  if (NON_EXECUTABLE.has(lang)) {
    outputPanel.classList.remove('hidden');
    outputContent.innerHTML = '';
    appendOutput(`▲  "${lang}" is a markup/config language and can't be executed.`, 'stderr');
    setOutputBadge('error', 'Not executable');
    return;
  }

  // Show running state
  setRunning(true);
  outputPanel.classList.remove('hidden');
  outputContent.innerHTML = '';
  setOutputBadge('running', '● Running…');
  appendOutput(`Running ${lang}…`, 'meta');

  try {
    const res = await fetch('/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, language: lang, stdin })
    });

    const result = await res.json();
    outputContent.innerHTML = '';

    if (!result.success) {
      // Compile error or runtime error
      if (result.stage === 'compile') {
        appendOutput('── Compile Error ──', 'meta');
        appendOutput(result.error, 'stderr');
        setOutputBadge('error', '✕ Compile Error');
      } else if (result.error && result.error.includes('Time limit')) {
        appendOutput('⏱  Time limit exceeded (10s)', 'stderr');
        setOutputBadge('error', 'TLE');
      } else if (result.error && result.error.includes('not found') || result.error && result.error.includes('not installed')) {
        appendOutput(`⚠  ${result.error}`, 'stderr');
        appendOutput('', 'meta');
        appendOutput('Make sure the compiler/runtime is installed:', 'meta');
        appendOutput('  C++  → install g++ (MinGW on Windows)', 'meta');
        appendOutput('  Python → install Python 3 from python.org', 'meta');
        appendOutput('  Java → install JDK from java.com', 'meta');
        appendOutput('  Rust → install from rustup.rs', 'meta');
        appendOutput('  Go   → install from go.dev', 'meta');
        setOutputBadge('error', 'Not Installed');
      } else {
        appendOutput(result.error || 'Unknown error', 'stderr');
        setOutputBadge('error', '✕ Error');
      }
    } else {
      // Success
      if (result.stdout) appendOutput(result.stdout, 'stdout');
      if (result.stderr) {
        appendOutput('── stderr ──', 'meta');
        appendOutput(result.stderr, 'stderr');
      }
      if (!result.stdout && !result.stderr) appendOutput('(no output)', 'meta');

      const exitLabel = result.exitCode !== 0 ? ` · exit ${result.exitCode}` : '';
      appendOutput(`\n── ✓ Finished in ${result.time}s${exitLabel} ──`, 'success-msg');
      setOutputBadge(result.exitCode !== 0 ? 'error' : 'success', `✓ ${result.time}s`);
    }

  } catch (err) {
    outputContent.innerHTML = '';
    appendOutput('Failed to reach the run server: ' + err.message, 'stderr');
    appendOutput('Make sure node server.js is running.', 'meta');
    setOutputBadge('error', 'Server Error');
  } finally {
    setRunning(false);
  }
}

function setRunning(on) {
  runBtn.disabled = on;
  runIcon.classList.toggle('hidden', on);
  runSpinner.classList.toggle('hidden', !on);
  runLabel.textContent = on ? 'Running…' : 'Run';
}

function appendOutput(text, cls) {
  if (!text) return;
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (i === lines.length - 1 && line === '') return;
    const span = document.createElement('span');
    span.className = `output-line ${cls}`;
    span.textContent = line;
    outputContent.appendChild(span);
  });
  outputContent.scrollTop = outputContent.scrollHeight;
}

function showOutput(lines, badgeType, lang) {
  outputPanel.classList.remove('hidden');
  outputContent.innerHTML = '';
  lines.forEach(({ text, cls }) => appendOutput(text, cls));
  setOutputBadge(badgeType, badgeType === 'error' ? '✕ Error' : '✓ OK');
}

function setOutputBadge(type, text) {
  outputBadge.className = `output-badge ${type}`;
  outputBadge.textContent = text;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

clearOutputBtn.addEventListener('click', () => {
  outputContent.innerHTML = '<span class="output-placeholder">Press Run ▶ to execute your code</span>';
  outputBadge.className = 'output-badge';
  outputBadge.textContent = '';
});

closeOutputBtn.addEventListener('click', () => {
  outputPanel.classList.add('hidden');
});

// ── State ──
let myId         = null;
let myColor      = null;
let isRemoteEdit = false; // block re-broadcasting remote updates
let toastTimeout = null;
let sessionStart = Date.now();

// ── Display Room ID ──
roomIdDisplay.textContent = roomId;

// ── Language → filename tab ──
const langExtMap = {
  javascript: 'main.js', typescript: 'main.ts', python: 'main.py',
  java: 'Main.java', cpp: 'main.cpp', c: 'main.c', rust: 'main.rs',
  go: 'main.go', html: 'index.html', css: 'style.css', json: 'data.json',
  sql: 'query.sql', bash: 'script.sh', markdown: 'README.md'
};

// ── Socket.IO ──
const socket = io();

socket.on('connect', () => {
  setStatus('connected', 'Connected');
  socket.emit('join-room', { roomId, userName });
});

socket.on('disconnect', () => {
  setStatus('disconnected', 'Disconnected');
});

socket.on('connect_error', () => {
  setStatus('disconnected', 'Connection error');
});

// Server sends current room state on join
socket.on('room-state', ({ code, language, users, yourId, yourColor }) => {
  myId    = yourId;
  myColor = yourColor;

  // Set code without triggering emit
  isRemoteEdit = true;
  codeEditor.value = code;
  isRemoteEdit = false;
  updateEditorMeta();
  updateLineNumbers();

  // Set language
  langSelect.value = language;
  activeTab.textContent = langExtMap[language] || 'main.js';

  // Render users
  renderUsers(users);
});

socket.on('user-joined', ({ id, name, color, users }) => {
  renderUsers(users);
  showToast(`${name} joined the room`, 'join');
});

socket.on('user-left', ({ id, name, users }) => {
  renderUsers(users);
  showToast(`${name} left the room`, 'leave');
});

socket.on('code-update', ({ code }) => {
  const sel   = codeEditor.selectionStart;
  const selE  = codeEditor.selectionEnd;
  const atEnd = sel === codeEditor.value.length;

  isRemoteEdit = true;
  codeEditor.value = code;
  isRemoteEdit = false;

  // Restore cursor if possible
  if (!atEnd) {
    codeEditor.setSelectionRange(
      Math.min(sel, code.length),
      Math.min(selE, code.length)
    );
  }

  updateEditorMeta();
  updateLineNumbers();
  flashSync();
});

socket.on('language-update', ({ language }) => {
  langSelect.value = language;
  activeTab.textContent = langExtMap[language] || 'main.js';
  showToast(`Language changed to ${language}`, 'info');
});

// ── Editor Events ──
codeEditor.addEventListener('input', () => {
  if (isRemoteEdit) return;
  updateEditorMeta();
  updateLineNumbers();
  socket.emit('code-change', { roomId, code: codeEditor.value });
});

// Tab key support
codeEditor.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = codeEditor.selectionStart;
    const end   = codeEditor.selectionEnd;
    codeEditor.value = codeEditor.value.substring(0, start) + '  ' + codeEditor.value.substring(end);
    codeEditor.selectionStart = codeEditor.selectionEnd = start + 2;
    codeEditor.dispatchEvent(new Event('input'));
  }
});

// Sync scroll between textarea and line numbers
codeEditor.addEventListener('scroll', () => {
  lineNumbers.scrollTop = codeEditor.scrollTop;
});

// ── Language Change ──
langSelect.addEventListener('change', () => {
  const lang = langSelect.value;
  activeTab.textContent = langExtMap[lang] || 'main.js';
  socket.emit('language-change', { roomId, language: lang });
});

// ── Copy Room ID ──
copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(roomId);
  } catch {
    // Fallback
    const ta = document.createElement('textarea');
    ta.value = roomId;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  copyIcon.classList.add('hidden');
  checkIcon.classList.remove('hidden');
  setTimeout(() => {
    copyIcon.classList.remove('hidden');
    checkIcon.classList.add('hidden');
  }, 1800);
  showToast('Room ID copied!', 'info');
});

// ── Leave ──
leaveBtn.addEventListener('click', () => {
  socket.emit('user-left', { roomId });
  sessionStorage.removeItem('cs_name');
  sessionStorage.removeItem('cs_room');
  window.location.href = '/';
});

// ── Helpers ──

function setStatus(type, text) {
  statusDot.className = `status-dot ${type}`;
  statusText.textContent = text;
}

function renderUsers(users) {
  userCount.textContent = users.length;
  userList.innerHTML = '';

  users.forEach(u => {
    const isYou = u.id === myId;
    const item  = document.createElement('div');
    item.className = `user-item${isYou ? ' is-you' : ''}`;

    const initials = u.name.slice(0, 2).toUpperCase();

    item.innerHTML = `
      <div class="user-avatar" style="background:${u.color}">${initials}</div>
      <div class="user-info">
        <div class="user-name">${escapeHtml(u.name)}</div>
        <div class="user-tag">${isYou ? '● you' : '● active'}</div>
      </div>
    `;
    userList.appendChild(item);
  });
}

function updateLineNumbers() {
  const lines = codeEditor.value.split('\n');
  lineCount.textContent = `${lines.length} line${lines.length !== 1 ? 's' : ''}`;

  const existing = lineNumbers.querySelectorAll('span').length;
  const needed   = lines.length;

  if (needed > existing) {
    const frag = document.createDocumentFragment();
    for (let i = existing + 1; i <= needed; i++) {
      const s = document.createElement('span');
      s.textContent = i;
      frag.appendChild(s);
    }
    lineNumbers.appendChild(frag);
  } else if (needed < existing) {
    const spans = lineNumbers.querySelectorAll('span');
    for (let i = existing; i > needed; i--) {
      spans[i - 1].remove();
    }
  }
}

function updateEditorMeta() {
  const len = codeEditor.value.length;
  charCount.textContent = `${len} char${len !== 1 ? 's' : ''}`;
}

function flashSync() {
  codeEditor.classList.remove('sync-flash');
  void codeEditor.offsetWidth; // reflow
  codeEditor.classList.add('sync-flash');
}

let toastHideTimer = null;
function showToast(msg, type = 'info') {
  toast.textContent = msg;
  toast.className = `toast ${type} show`;
  clearTimeout(toastHideTimer);
  toastHideTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Session Timer ──
setInterval(() => {
  const elapsed = Math.floor((Date.now() - sessionStart) / 1000);
  const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const s = String(elapsed % 60).padStart(2, '0');
  sessionTimer.textContent = `${m}:${s}`;
}, 1000);

// Initialize meta
updateEditorMeta();
updateLineNumbers();
