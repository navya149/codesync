const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { exec, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ── In-memory room store ──
const rooms = {};
const USER_COLORS = [
  '#00ff88', '#ff6b6b', '#4ecdc4', '#ffe66d', '#a29bfe',
  '#fd79a8', '#55efc4', '#fdcb6e', '#e17055', '#74b9ff'
];

function getRandomColor(usedColors) {
  const available = USER_COLORS.filter(c => !usedColors.includes(c));
  if (available.length > 0) return available[Math.floor(Math.random() * available.length)];
  return USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
}

function getRoomUserList(roomId) {
  if (!rooms[roomId]) return [];
  return Object.entries(rooms[roomId].users).map(([id, u]) => ({ id, name: u.name, color: u.color }));
}

// ── /run endpoint ──
// Language config: { ext, compile(src, bin) | null, run(bin, src) }
const LANG_CONFIG = {
  javascript: {
    ext: 'js',
    compile: null,
    run: (tmp) => `node "${tmp}.js"`
  },
  python: {
    ext: 'py',
    compile: null,
    run: (tmp) => `python "${tmp}.py"` // tries python first
  },
  cpp: {
    ext: 'cpp',
    compile: (tmp) => `g++ -o "${tmp}.out" "${tmp}.cpp" -std=c++17`,
    run: (tmp) => `"${tmp}.out"`
  },
  c: {
    ext: 'c',
    compile: (tmp) => `gcc -o "${tmp}.out" "${tmp}.c"`,
    run: (tmp) => `"${tmp}.out"`
  },
  java: {
    ext: 'java',
    // Java needs class name = filename; wrap in Main class
    compile: (tmp) => `javac "${tmp}.java"`,
    run: (tmp) => `java -cp "${path.dirname(tmp)}" Main`
  },
  typescript: {
    ext: 'ts',
    compile: (tmp) => `npx tsc --outDir "${path.dirname(tmp)}" "${tmp}.ts" --esModuleInterop --skipLibCheck 2>&1 || tsc --outDir "${path.dirname(tmp)}" "${tmp}.ts" --esModuleInterop --skipLibCheck`,
    run: (tmp) => `node "${tmp}.js"`
  },
  rust: {
    ext: 'rs',
    compile: (tmp) => `rustc -o "${tmp}.out" "${tmp}.rs"`,
    run: (tmp) => `"${tmp}.out"`
  },
  go: {
    ext: 'go',
    compile: null,
    run: (tmp) => `go run "${tmp}.go"`
  },
  bash: {
    ext: 'sh',
    compile: null,
    run: (tmp) => `bash "${tmp}.sh"`
  }
};

// Check if a command exists on this system
function commandExists(cmd) {
  return new Promise((resolve) => {
    exec(`which ${cmd} 2>/dev/null || where ${cmd} 2>/dev/null`, (err) => resolve(!err));
  });
}

// Map language to the binary needed
const LANG_BINARY = {
  javascript: 'node', python: 'python3', cpp: 'g++', c: 'gcc',
  java: 'javac', typescript: 'node', rust: 'rustc', go: 'go', bash: 'bash'
};

function runCmd(cmd, stdin, timeoutMs) {
  return new Promise((resolve) => {
    const proc = exec(cmd, { timeout: timeoutMs, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
      resolve({ stdout: stdout || '', stderr: stderr || '', code: err ? err.code : 0, timedOut: err && err.killed });
    });
    if (stdin && proc.stdin) {
      proc.stdin.write(stdin);
      proc.stdin.end();
    }
  });
}

app.post('/run', async (req, res) => {
  const { code, language, stdin = '' } = req.body;
  const cfg = LANG_CONFIG[language];

  if (!cfg) {
    return res.json({ success: false, error: `Language "${language}" is not executable on this server.` });
  }

  // Check if compiler/runtime is available
  const binary = LANG_BINARY[language];
  if (binary) {
    const exists = await commandExists(binary);
    if (!exists) {
      const hints = {
        'g++':    'C++ needs g++ — install GCC: https://gcc.gnu.org',
        'gcc':    'C needs gcc — install GCC: https://gcc.gnu.org',
        'python3':'Python needs python3 — install: https://python.org',
        'javac':  'Java needs JDK — install: https://adoptium.net',
        'rustc':  'Rust needs rustc — install: https://rustup.rs',
        'go':     'Go needs go — install: https://go.dev',
      };
      cleanup && true;
      return res.json({ success: false, error: hints[binary] || `${binary} is not installed on this server.` });
    }
  }

  // Write code to temp file
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-'));
  const baseName = language === 'java' ? 'Main' : 'code';
  const tmpBase = path.join(tmpDir, baseName);
  const srcFile = `${tmpBase}.${cfg.ext}`;

  // For Java, ensure class is named Main
  let finalCode = code;
  if (language === 'java' && !code.includes('class Main')) {
    finalCode = code.replace(/public\s+class\s+\w+/, 'public class Main')
                    .replace(/class\s+\w+/, 'class Main');
  }

  fs.writeFileSync(srcFile, finalCode);

  const startTime = Date.now();

  try {
    // Compile if needed
    if (cfg.compile) {
      const compileCmd = cfg.compile(tmpBase);
      console.log(`[run] compile: ${compileCmd}`);
      const compileResult = await runCmd(compileCmd, '', 15000);

      if (compileResult.code !== 0 || compileResult.stderr) {
        const errText = compileResult.stderr || compileResult.stdout || 'Compile failed';
        cleanup(tmpDir);
        return res.json({ success: false, stage: 'compile', error: errText });
      }
    }

    // Run
    const runCmd2 = cfg.run(tmpBase);
    console.log(`[run] execute: ${runCmd2}`);
    const runResult = await runCmd(runCmd2, stdin, 10000);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

    cleanup(tmpDir);

    if (runResult.timedOut) {
      return res.json({ success: false, stage: 'run', error: 'Time limit exceeded (10s)' });
    }

    return res.json({
      success: true,
      stdout: runResult.stdout,
      stderr: runResult.stderr,
      exitCode: runResult.code,
      time: elapsed
    });

  } catch (err) {
    cleanup(tmpDir);
    return res.json({ success: false, error: err.message });
  }
});

function cleanup(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

// ── Socket.IO ──
io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  socket.on('join-room', ({ roomId, userName }) => {
    if (!rooms[roomId]) {
      rooms[roomId] = { code: '', language: 'javascript', users: {} };
    }
    const room = rooms[roomId];
    const usedColors = Object.values(room.users).map(u => u.color);
    const color = getRandomColor(usedColors);

    room.users[socket.id] = { name: userName, color };
    socket.join(roomId);
    socket.roomId = roomId;
    socket.userName = userName;

    console.log(`[~] ${userName} joined room ${roomId}`);

    socket.emit('room-state', {
      code: room.code,
      language: room.language,
      users: getRoomUserList(roomId),
      yourId: socket.id,
      yourColor: color
    });

    socket.to(roomId).emit('user-joined', {
      id: socket.id, name: userName, color,
      users: getRoomUserList(roomId)
    });
  });

  socket.on('code-change', ({ roomId, code }) => {
    if (!rooms[roomId]) return;
    rooms[roomId].code = code;
    socket.to(roomId).emit('code-update', { code });
  });

  socket.on('language-change', ({ roomId, language }) => {
    if (!rooms[roomId]) return;
    rooms[roomId].language = language;
    socket.to(roomId).emit('language-update', { language });
  });

  function handleLeave() {
    const roomId = socket.roomId;
    if (!roomId || !rooms[roomId]) return;
    const user = rooms[roomId].users[socket.id];
    if (!user) return;
    delete rooms[roomId].users[socket.id];
    console.log(`[-] ${user.name} left room ${roomId}`);
    if (Object.keys(rooms[roomId].users).length === 0) {
      delete rooms[roomId];
    } else {
      socket.to(roomId).emit('user-left', {
        id: socket.id, name: user.name,
        users: getRoomUserList(roomId)
      });
    }
  }

  socket.on('user-left', handleLeave);
  socket.on('disconnect', () => { console.log(`[-] Disconnected: ${socket.id}`); handleLeave(); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🟢 CodeSync running at http://localhost:${PORT}\n`);
});
