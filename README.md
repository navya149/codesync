# CodeSync 🚀

A real-time collaborative code editor. Multiple users can write code together in the same room — changes sync instantly.

## Features
- Real-time collaboration via Socket.IO
- Run code locally (C++, Python, JavaScript, Java, Go, Rust, Bash)
- Room-based sessions with shareable IDs
- Dark theme, JetBrains Mono font
- No login required

## Run Locally
```bash
npm install
node server.js
# open http://localhost:3000
```

## Deploy to Railway
1. Push this repo to GitHub
2. Go to railway.app → New Project → Deploy from GitHub
3. Select this repo → Deploy
4. Done — Railway auto-detects Node.js and runs `npm start`

## Tech Stack
- Backend: Node.js + Express + Socket.IO
- Frontend: Vanilla HTML/CSS/JS
- Code execution: local compilers via child_process
